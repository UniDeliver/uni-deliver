import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import { AccountStatus, OrderStatus, Role } from '@unideliver/shared';
import { AuditLogModel } from '../models/audit-log.model';
import { FeedbackModel } from '../models/feedback.model';
import { OrderModel } from '../models/order.model';
import { IUser, UserModel } from '../models/user.model';
import { ApiHarness } from './api-harness';

/** Who may use the admin API, and what happens when two admins act at the same moment (SHA-5). */

const api = new ApiHarness();
let admin: IUser;
let secondAdmin: IUser;
let customer: IUser;
let riders: IUser[];

before(() => api.start('admin_access'));
after(() => api.stop());
beforeEach(async () => {
  await api.clear();
  [admin, secondAdmin, customer, ...riders] = await Promise.all([
    api.user(Role.ADMIN, 'Ops Admin'),
    api.user(Role.ADMIN, 'Second Admin'),
    api.user(Role.CUSTOMER, 'Ama Perera'),
    api.user(Role.RIDER, 'Kasun'),
    api.user(Role.RIDER, 'Nimal'),
    api.user(Role.RIDER, 'Ruwan'),
  ]);
  await UserModel.updateMany({ role: Role.RIDER }, { $set: { 'rider.isAvailable': true } });
});

const acceptedOrder = () =>
  OrderModel.create({
    orderNo: 'UD-TEST-1',
    customerId: customer._id,
    restaurantId: new mongoose.Types.ObjectId(),
    restaurantName: 'Campus Café',
    riderId: riders[0]!._id,
    items: [{ menuItemId: new mongoose.Types.ObjectId(), name: 'Kottu', unitPrice: 60000, quantity: 1, subtotal: 60000 }],
    pricing: { itemsSubtotal: 60000, deliveryFee: 15000, total: 75000 },
    deliveryAddress: { label: 'Hostel', zoneName: 'Hostel B', addressLine1: 'Room 1' },
    status: OrderStatus.ACCEPTED,
    statusHistory: [{ status: OrderStatus.ACCEPTED, at: new Date(), byRole: Role.RIDER }],
    payment: { expected: 75000 },
    idempotencyKey: 'seed-1',
    requestFingerprint: 'fp-1',
  });

async function openTicket(): Promise<string> {
  const res = await api.call(customer, 'POST', '/feedback', { kind: 'suggestion', topic: 'other', message: 'Please add more outlets.' });
  assert.equal(res.status, 201);
  return res.body.data.id;
}

const reassignTo = (rider: IUser) => ({
  riderId: String(rider._id),
  expectedStatus: OrderStatus.ACCEPTED,
  expectedRiderId: String(riders[0]!._id),
  reason: 'Bike broke down',
});

test('every admin route refuses visitors, customers, riders and suspended admins', async () => {
  const order = await acceptedOrder();
  const ticket = await openTicket();
  const id = String(new mongoose.Types.ObjectId());
  // Add new /admin routes here.
  const routes: [string, string, object?][] = [
    ['GET', '/admin/orders'],
    ['GET', `/admin/orders/${order._id}`],
    ['PATCH', `/admin/orders/${order._id}/assign`, reassignTo(riders[1]!)],
    ['GET', '/admin/reports/summary?from=2026-12-07&to=2026-12-07'],
    ['GET', '/admin/reports/export?from=2026-12-07&to=2026-12-07&table=daily'],
    ['GET', '/admin/feedback'],
    ['PATCH', `/admin/feedback/${ticket}`, { status: 'in_review' }],
    ['POST', `/admin/feedback/${ticket}/responses`, { message: 'Hello', visibleToCustomer: true }],
    ['GET', '/admin/payments?from=2026-12-07&to=2026-12-07'],
    ['POST', `/admin/payments/${order._id}/corrections`, { type: 'reverse', reason: 'Not allowed here', expectedNetCollected: 0 }],
    ['GET', '/admin/riders'],
    ['POST', '/admin/riders', { name: 'New Rider', phone: '+94771112223' }],
    ['GET', '/admin/users'],
    ['PATCH', `/admin/users/${customer._id}/status`, { status: 'suspended' }],
    ['GET', '/admin/settings'],
    ['POST', '/admin/uploads/image'],
    ['GET', '/admin/restaurants'],
    ['POST', '/admin/restaurants', { name: 'New outlet' }],
    ['GET', `/admin/restaurants/${id}`],
    ['PATCH', `/admin/restaurants/${id}`, { name: 'Renamed' }],
    ['PATCH', `/admin/restaurants/${id}/availability`, { isOpen: false }],
    ['DELETE', `/admin/restaurants/${id}`],
    ['GET', `/admin/restaurants/${id}/menu-items`],
    ['POST', `/admin/restaurants/${id}/menu-items`, { name: 'Kottu' }],
    ['GET', `/admin/restaurants/${id}/menu-items/${id}`],
    ['PATCH', `/admin/restaurants/${id}/menu-items/${id}`, { name: 'Kottu' }],
    ['PATCH', `/admin/restaurants/${id}/menu-items/${id}/availability`, { isAvailable: false }],
    ['DELETE', `/admin/restaurants/${id}/menu-items/${id}`],
    ['GET', `/admin/restaurants/${id}/categories`],
    ['POST', `/admin/restaurants/${id}/categories`, { name: 'Rice' }],
    ['PATCH', `/admin/restaurants/${id}/categories/Rice`, { name: 'Noodles' }],
    ['DELETE', `/admin/restaurants/${id}/categories/Rice`],
  ];
  const suspended = await api.user(Role.ADMIN, 'Old Admin', AccountStatus.SUSPENDED);
  const users = await UserModel.countDocuments();

  for (const [method, path, body] of routes) {
    assert.equal((await api.call(null, method, path, body)).status, 401, `visitor ${method} ${path}`);
    for (const user of [customer, riders[0]!, suspended]) {
      assert.equal((await api.call(user, method, path, body)).status, 403, `${user.name} ${method} ${path}`);
    }
  }

  assert.equal(String((await OrderModel.findById(order._id))!.riderId), String(riders[0]!._id));
  assert.equal((await FeedbackModel.findById(ticket))!.status, 'open');
  assert.equal((await UserModel.findById(customer._id))!.status, AccountStatus.ACTIVE);
  assert.equal(await UserModel.countDocuments(), users);
  assert.equal(await AuditLogModel.countDocuments(), 0);
});

test('an admin who is suspended while signed in loses access at once', async () => {
  assert.equal((await api.call(secondAdmin, 'GET', '/admin/orders')).status, 200);
  await UserModel.updateOne({ _id: secondAdmin._id }, { $set: { status: AccountStatus.SUSPENDED } });
  assert.equal((await api.call(secondAdmin, 'GET', '/admin/orders')).status, 403);
});

test('two admins reassigning one order at the same moment: one wins, the other is refused', async () => {
  const order = await acceptedOrder();
  const path = `/admin/orders/${order._id}/assign`;
  const results = await Promise.all([
    api.call(admin, 'PATCH', path, reassignTo(riders[1]!)),
    api.call(secondAdmin, 'PATCH', path, reassignTo(riders[2]!)),
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(results.find(r => r.status === 409)!.body.error.code, 'ORDER_ASSIGNMENT_STALE');

  const winner = results[0]!.status === 200 ? { by: admin, rider: riders[1]! } : { by: secondAdmin, rider: riders[2]! };
  assert.equal(String((await OrderModel.findById(order._id))!.riderId), String(winner.rider._id));
  const audit = await AuditLogModel.find({ entityId: String(order._id) }).lean();
  assert.deepEqual(audit.map(a => [a.action, String(a.actorId)]), [['order.reassign', String(winner.by._id)]]);
});

test('two admins closing one ticket at the same moment: one wins, the other is refused', async () => {
  const ticket = await openTicket();
  const results = await Promise.all([
    api.call(admin, 'PATCH', `/admin/feedback/${ticket}`, { status: 'resolved', expectedStatus: 'open', resolutionSummary: 'Outlets added.' }),
    api.call(secondAdmin, 'PATCH', `/admin/feedback/${ticket}`, { status: 'dismissed', expectedStatus: 'open', reason: 'Duplicate' }),
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(results.find(r => r.status === 409)!.body.error.code, 'FEEDBACK_STALE');

  const saved = (await FeedbackModel.findById(ticket))!;
  assert.equal(saved.status, results[0]!.status === 200 ? 'resolved' : 'dismissed');
  assert.equal(saved.statusHistory.length, 2);
  assert.equal(await AuditLogModel.countDocuments({ entityId: ticket }), 1);
});
