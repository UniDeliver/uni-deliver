import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import { AccountStatus, OrderStatus, PaymentStatus, Role } from '@unideliver/shared';
import { OrderModel } from '../models/order.model';
import { IUser } from '../models/user.model';
import { ApiHarness } from './api-harness';

/** GET /admin/reports/summary against stored orders: docs/admin/SHA-1-report-metrics.md §5. */

const api = new ApiHarness();
let admin: IUser;
let customer: IUser;
let kasun: IUser;
let nimal: IUser;

before(() => api.start('reports'));
after(() => api.stop());
beforeEach(async () => {
  await api.clear();
  [admin, customer, kasun, nimal] = await Promise.all([
    api.user(Role.ADMIN, 'Ops Admin'),
    api.user(Role.CUSTOMER, 'Ama Perera'),
    api.user(Role.RIDER, 'Kasun'),
    api.user(Role.RIDER, 'Nimal'),
  ]);
});

/** Local Asia/Colombo time → Date. */
const lk = (s: string) => new Date(`${s}:00+05:30`);
const summary = (user: IUser | null, from: string, to = from) =>
  api.call(user, 'GET', `/admin/reports/summary?from=${from}&to=${to}`);

let seq = 0;
async function seed(o: {
  placed: string;
  food: number;
  fee: number;
  rider?: IUser;
  delivered?: string;
  cancelled?: string;
  collected?: number | null;
  status?: OrderStatus;
}) {
  seq += 1;
  const total = o.food + o.fee;
  const status = o.status ?? (o.delivered ? OrderStatus.DELIVERED : o.cancelled ? OrderStatus.CANCELLED : OrderStatus.PENDING);
  const collected = o.collected === undefined ? (o.delivered ? total : null) : o.collected;
  const doc = await OrderModel.create({
    orderNo: `UD-TEST-${seq}`,
    customerId: customer._id,
    restaurantId: new mongoose.Types.ObjectId(),
    restaurantName: 'Campus Café',
    riderId: o.rider?._id ?? null,
    items: [{ menuItemId: new mongoose.Types.ObjectId(), name: 'Kottu', unitPrice: o.food, quantity: 1, subtotal: o.food }],
    pricing: { itemsSubtotal: o.food, deliveryFee: o.fee, total },
    deliveryAddress: { label: 'Hostel', zoneName: 'Hostel B', addressLine1: 'Room 1' },
    status,
    statusHistory: [
      { status: OrderStatus.PENDING, at: lk(o.placed), byRole: Role.CUSTOMER },
      ...(o.delivered ? [{ status: OrderStatus.DELIVERED, at: lk(o.delivered), byRole: Role.RIDER }] : []),
      ...(o.cancelled ? [{ status: OrderStatus.CANCELLED, at: lk(o.cancelled), byRole: Role.CUSTOMER }] : []),
    ],
    payment: {
      expected: total,
      status: collected === null ? PaymentStatus.UNPAID : PaymentStatus.COLLECTED,
      amountCollected: collected,
      collectedAt: collected === null ? null : lk(o.delivered!),
    },
    cancellation: o.cancelled ? { byRole: Role.CUSTOMER, at: lk(o.cancelled) } : null,
    idempotencyKey: `seed-${seq}`,
    requestFingerprint: `fp-${seq}`,
  });
  // placedAt is the createdAt timestamp, so set it directly.
  await OrderModel.collection.updateOne({ _id: doc._id }, { $set: { placedAt: lk(o.placed) } });
  return doc;
}

async function seedWorkedExample() {
  await seed({ placed: '2026-12-07T12:10', food: 120000, fee: 15000, rider: kasun, delivered: '2026-12-07T12:48' });
  await seed({ placed: '2026-12-07T13:05', food: 80000, fee: 10000, rider: nimal, delivered: '2026-12-07T13:40' });
  await seed({ placed: '2026-12-07T13:20', food: 50000, fee: 10000, cancelled: '2026-12-07T13:22' });
  await seed({ placed: '2026-12-07T19:00', food: 60000, fee: 15000, rider: kasun, status: OrderStatus.OUT_FOR_DELIVERY });
  // Placed before midnight, delivered after it.
  await seed({ placed: '2026-12-06T23:50', food: 40000, fee: 10000, rider: kasun, delivered: '2026-12-07T00:25' });
}

test('only an active admin can read reports', async () => {
  const suspended = await api.user(Role.ADMIN, 'Old Admin', AccountStatus.SUSPENDED);
  assert.equal((await summary(null, '2026-12-07')).status, 401);
  for (const user of [customer, kasun, suspended]) {
    assert.equal((await summary(user, '2026-12-07')).status, 403, user.name);
  }
  assert.equal((await summary(admin, '2026-12-07')).status, 200);
});

test('seeded orders give the worked example totals, and food cash is not platform income', async () => {
  await seedWorkedExample();
  const { body } = await summary(admin, '2026-12-07');
  const s = body.data.summary;
  assert.deepEqual([s.volume.placed, s.volume.delivered, s.volume.cancelled], [4, 3, 1]);
  assert.equal(s.money.grossFoodValue, 240000);
  assert.equal(s.money.deliveryFees, 35000);
  assert.equal(s.money.codCollected, 275000);
  assert.equal(s.money.platformFeeIncome, 0);
  assert.equal(s.reconciliation.ok, true);
  assert.equal(s.performance.deliveryMinutes.median, 35);
  assert.deepEqual(
    s.riders.map((r: any) => [r.riderName, r.delivered]).sort(),
    [['Kasun', 2], ['Nimal', 1]],
  );
  assert.equal(body.data.live.inProgress, 1);
});

test('an order delivered after midnight counts on the delivery day', async () => {
  await seedWorkedExample();
  const day = (await summary(admin, '2026-12-06')).body.data.summary;
  assert.deepEqual([day.volume.placed, day.volume.delivered, day.money.codCollected], [1, 0, 0]);

  const range = (await summary(admin, '2026-12-06', '2026-12-07')).body.data;
  assert.equal(range.summary.volume.placed, 5);
  assert.deepEqual(range.daily.map((d: any) => [d.from, d.volume.placed, d.volume.delivered]), [
    ['2026-12-07', 4, 3],
    ['2026-12-06', 1, 0],
  ]);
});

test('an empty period returns zeros and nulls', async () => {
  await seedWorkedExample();
  const { status, body } = await summary(admin, '2026-11-01', '2026-11-02');
  assert.equal(status, 200);
  const s = body.data.summary;
  assert.deepEqual([s.volume.placed, s.volume.delivered, s.money.codCollected, s.money.grossFoodValue], [0, 0, 0, 0]);
  assert.equal(s.money.averageOrderValue, null);
  assert.equal(s.performance.deliveryMinutes.median, null);
  assert.deepEqual(s.riders, []);
  assert.equal(body.data.daily.length, 2);
});

test('short cash is a mismatch and uncollected cash is outstanding', async () => {
  const short = await seed({ placed: '2026-12-07T12:00', food: 80000, fee: 10000, rider: nimal, delivered: '2026-12-07T12:30', collected: 85000 });
  await seed({ placed: '2026-12-07T14:00', food: 40000, fee: 10000, rider: nimal, delivered: '2026-12-07T14:30', collected: null });
  const s = (await summary(admin, '2026-12-07')).body.data.summary;
  assert.equal(s.reconciliation.ok, false);
  assert.ok(s.reconciliation.mismatchOrderIds.includes(String(short._id)));
  assert.equal(s.money.codCollected, 85000);
  assert.equal(s.money.codOutstanding, 50000);
});

test('invalid ranges are rejected with 422', async () => {
  for (const [from, to] of [['2026-12-08', '2026-12-07'], ['2026-02-30', '2026-03-01'], ['2026-01-01', '2026-12-31'], ['today', 'today']]) {
    assert.equal((await summary(admin, from!, to)).status, 422, `${from}..${to}`);
  }
  assert.equal((await api.call(admin, 'GET', '/admin/reports/summary')).status, 422);
});
