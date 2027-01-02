import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import { OrderStatus, Role, SOCKET_EVENTS, toLocalDate } from '@unideliver/shared';
import { AuditLogModel } from '../models/audit-log.model';
import { OrderModel } from '../models/order.model';
import { SettingsModel } from '../models/settings.model';
import { IUser, UserModel } from '../models/user.model';
import { setRealtimeServer } from '../realtime/realtime.events';
import { ApiHarness } from './api-harness';

/**
 * SHA-4/SHA-5: every step goes through the team's real services (assignment, delivery, COD,
 * corrections, feedback), and the admin report must follow.
 */

const api = new ApiHarness();
let admin: IUser;
let customer: IUser;
let kasun: IUser;
let nimal: IUser;
let from: string;
let to: string;

before(() => api.start('operations_journey'));
after(() => {
  setRealtimeServer(null);
  return api.stop();
});
beforeEach(async () => {
  await api.clear();
  [admin, customer, kasun, nimal] = await Promise.all([
    api.user(Role.ADMIN, 'Ops Admin'),
    api.user(Role.CUSTOMER, 'Ama Perera'),
    api.user(Role.RIDER, 'Kasun'),
    api.user(Role.RIDER, 'Nimal'),
  ]);
  await UserModel.updateMany({ role: Role.RIDER }, { $set: { 'rider.isAvailable': true } });
  await setRiderPercent(80);
  // Two days, so the test also passes when it runs over midnight.
  const now = Date.now();
  [from, to] = [toLocalDate(now), toLocalDate(now + 24 * 60 * 60_000)];
});

const setRiderPercent = (riderEarningPercentOfFee: number) =>
  SettingsModel.findOneAndUpdate(
    { _id: 'global' },
    {
      deliveryZones: [{ name: 'Hostel B', fee: 15000, isActive: true }],
      cancellationWindowMinutes: 5,
      serviceHours: { open: '08:00', close: '22:00', timezone: 'Asia/Colombo' },
      isAcceptingOrders: true,
      riderEarningPercentOfFee,
    },
    { upsert: true },
  );

const placeOrder = (n: number) =>
  OrderModel.create({
    orderNo: `UD-TEST-${n}`,
    customerId: customer._id,
    restaurantId: new mongoose.Types.ObjectId(),
    restaurantName: 'Campus Café',
    riderId: null,
    items: [{ menuItemId: new mongoose.Types.ObjectId(), name: 'Kottu', unitPrice: 60000, quantity: 1, subtotal: 60000 }],
    pricing: { itemsSubtotal: 60000, deliveryFee: 15000, total: 75000 },
    deliveryAddress: { label: 'Hostel', zoneName: 'Hostel B', addressLine1: 'Room 1' },
    status: OrderStatus.PENDING,
    statusHistory: [{ status: OrderStatus.PENDING, at: new Date(), byRole: Role.CUSTOMER }],
    payment: { expected: 75000 },
    idempotencyKey: `seed-${n}`,
    requestFingerprint: `fp-${n}`,
  });

async function ok(user: IUser, method: string, path: string, body?: object) {
  const res = await api.call(user, method, path, body);
  assert.ok(res.status < 300, `${method} ${path}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body?.data;
}
const report = async () => (await ok(admin, 'GET', `/admin/reports/summary?from=${from}&to=${to}`)).summary;
const paymentRow = async () => (await ok(admin, 'GET', `/admin/payments?from=${from}&to=${to}`)).items[0];

async function deliver(orderId: string, rider: IUser) {
  const steps = [OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.PICKED_UP, OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED];
  for (let i = 1; i < steps.length; i++) {
    if (steps[i] === OrderStatus.DELIVERED) {
      await ok(rider, 'POST', `/rider/orders/${orderId}/collect-payment`, { amountCollected: 75000, collectionId: `collect-${orderId}` });
    }
    await ok(rider, 'PATCH', `/rider/orders/${orderId}/status`, { expectedStatus: steps[i - 1], status: steps[i] });
  }
}

test('reports follow an order through reassignment, delivery, cash, corrections and a reversal', async () => {
  const events: string[] = [];
  const target = { emit: (event: string) => events.push(event) };
  setRealtimeServer({ to: (room: string) => (room === 'admins' ? target : { emit: () => true }) } as never);

  const order = await placeOrder(1);
  const id = String(order._id);
  await ok(admin, 'PATCH', `/admin/orders/${id}/assign`, { riderId: String(kasun._id), expectedStatus: 'pending' });
  await ok(admin, 'PATCH', `/admin/orders/${id}/assign`, {
    riderId: String(nimal._id),
    expectedStatus: 'accepted',
    expectedRiderId: String(kasun._id),
    reason: 'Bike broke down',
  });
  await deliver(id, nimal);

  let s = await report();
  assert.deepEqual([s.volume.placed, s.volume.delivered, s.performance.reassignments], [1, 1, 1]);
  assert.deepEqual([s.money.grossFoodValue, s.money.deliveryFees, s.money.codCollected, s.money.codOutstanding], [60000, 15000, 75000, 0]);
  assert.deepEqual([s.money.riderShare, s.money.platformFeeIncome], [12000, 3000]);
  assert.deepEqual(s.riders.map((r: any) => [r.riderName, r.delivered, r.riderShare]), [['Nimal', 1, 12000]]);
  assert.equal(s.reconciliation.ok, true);

  // The share was fixed when the cash was recorded, so a new setting does not rewrite it.
  await setRiderPercent(50);
  assert.equal((await report()).money.riderShare, 12000);

  const correct = (body: object) => ok(admin, 'POST', `/admin/payments/${id}/corrections`, body);
  await correct({ type: 'adjust', amount: -5000, reason: 'Counted LKR 50 short', expectedNetCollected: 75000 });
  s = await report();
  assert.deepEqual([s.money.codCollected, s.reconciliation.ok, s.reconciliation.difference], [70000, false, -5000]);
  assert.equal((await paymentRow()).state, 'mismatch');

  await correct({ type: 'adjust', amount: 5000, reason: 'Found the missing note', expectedNetCollected: 70000 });
  s = await report();
  assert.deepEqual([s.money.codCollected, s.reconciliation.ok], [75000, true]);
  assert.equal((await paymentRow()).state, 'corrected');

  const detail = await ok(admin, 'GET', `/admin/orders/${id}`);
  assert.deepEqual([detail.payment.originalCollected, detail.payment.amountCollected], [75000, 75000]);
  assert.deepEqual(detail.payment.corrections.map((c: any) => [c.amount, c.reason]), [
    [-5000, 'Counted LKR 50 short'],
    [5000, 'Found the missing note'],
  ]);

  const stale = await api.call(admin, 'POST', `/admin/payments/${id}/corrections`, {
    type: 'adjust', amount: 100, reason: 'An old screen was open', expectedNetCollected: 70000,
  });
  assert.deepEqual([stale.status, stale.body.error.code], [409, 'PAYMENT_STALE']);

  await correct({ type: 'reverse', reason: 'Cash was never handed over', expectedNetCollected: 75000 });
  s = await report();
  assert.deepEqual([s.volume.delivered, s.money.codCollected, s.money.codOutstanding], [1, 0, 75000]);
  assert.equal((await paymentRow()).state, 'unpaid');
  assert.equal((await OrderModel.findById(id))!.status, OrderStatus.DELIVERED);

  assert.equal(await AuditLogModel.countDocuments({ action: 'payment.correction', actorId: admin._id }), 3);
  assert.equal(events.filter(e => e === SOCKET_EVENTS.PAYMENT_COLLECTED).length, 1);
  assert.equal(events.filter(e => e === SOCKET_EVENTS.PAYMENT_CORRECTED).length, 3);
});

test('an order the customer cancels adds no money and is not listed for reconciliation', async () => {
  const order = await placeOrder(2);
  await ok(customer, 'POST', `/orders/${order._id}/cancel`, { reason: 'Changed my mind' });
  const s = await report();
  assert.deepEqual([s.volume.placed, s.volume.cancelled, s.volume.cancelledByRole.customer], [1, 1, 1]);
  assert.deepEqual([s.money.grossFoodValue, s.money.deliveryFees, s.money.codCollected, s.money.codOutstanding], [0, 0, 0, 0]);
  assert.equal(await paymentRow(), undefined);
});

test('a complaint sent from the order screen reaches the admin, and the reply reaches the customer', async () => {
  const order = await placeOrder(3);
  // The body the mobile feedback form sends (mobile/src/app/(customer)/(tabs)/feedback/[orderId].tsx).
  const ticket = await ok(customer, 'POST', '/feedback', {
    kind: 'complaint', topic: 'late_delivery', orderId: String(order._id), message: 'The food came very late.',
  });
  const queue = (await api.call(admin, 'GET', '/admin/feedback?status=open')).body.data;
  assert.deepEqual(queue.map((f: any) => [f.id, f.orderNo]), [[ticket.id, 'UD-TEST-3']]);
  assert.deepEqual((await ok(admin, 'GET', `/admin/orders/${order._id}`)).feedbackTicketNos, [ticket.ticketNo]);

  await ok(admin, 'POST', `/admin/feedback/${ticket.id}/responses`, { message: 'Sorry, we are checking.', visibleToCustomer: true });
  const seen = await ok(customer, 'GET', `/feedback/${ticket.id}`);
  assert.deepEqual([seen.status, seen.thread[0].message], ['in_review', 'Sorry, we are checking.']);
});
