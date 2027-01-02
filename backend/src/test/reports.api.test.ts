import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import { AccountStatus, OrderStatus, PaymentStatus, Role } from '@unideliver/shared';
import { AuditLogModel } from '../models/audit-log.model';
import { OrderModel } from '../models/order.model';
import { IUser, UserModel } from '../models/user.model';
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

/** Local Asia/Colombo time (minutes, or down to milliseconds) → Date. */
const lk = (s: string) => new Date(`${s.length === 16 ? `${s}:00` : s}+05:30`);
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
  cancelledBy?: Role;
  collected?: number | null;
  /** Defaults to the delivery time. */
  collectedAt?: string;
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
      ...(o.cancelled ? [{ status: OrderStatus.CANCELLED, at: lk(o.cancelled), byRole: o.cancelledBy ?? Role.CUSTOMER }] : []),
    ],
    payment: {
      expected: total,
      status: collected === null ? PaymentStatus.UNPAID : PaymentStatus.COLLECTED,
      amountCollected: collected,
      collectedAt: collected === null ? null : lk(o.collectedAt ?? o.delivered!),
    },
    cancellation: o.cancelled ? { byRole: o.cancelledBy ?? Role.CUSTOMER, at: lk(o.cancelled) } : null,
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
  assert.deepEqual(body.data.placedByHour, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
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

/** The numbers that must add up across days. */
const totals = (s: any) => ({
  placed: s.volume.placed,
  delivered: s.volume.delivered,
  cancelled: s.volume.cancelled,
  food: s.money.grossFoodValue,
  fees: s.money.deliveryFees,
  collected: s.money.codCollected,
  outstanding: s.money.codOutstanding,
});

test('the first and last millisecond of a day belong to that day', async () => {
  for (const at of ['2026-12-06T23:59:59.999', '2026-12-07T00:00:00.000', '2026-12-07T23:59:59.999', '2026-12-08T00:00:00.000']) {
    await seed({ placed: at, delivered: at, food: 10000, fee: 1000, rider: kasun });
    await seed({ placed: at, cancelled: at, food: 70000, fee: 7000 });
  }
  for (const [day, n] of [['2026-12-06', 1], ['2026-12-07', 2], ['2026-12-08', 1]] as const) {
    const { summary: s, placedByHour } = (await summary(admin, day)).body.data;
    assert.deepEqual(
      totals(s),
      { placed: 2 * n, delivered: n, cancelled: n, food: 10000 * n, fees: 1000 * n, collected: 11000 * n, outstanding: 0 },
      day,
    );
    assert.equal(placedByHour[0], day === '2026-12-06' ? 0 : 2, `${day} 00:00`);
    assert.equal(placedByHour[23], day === '2026-12-08' ? 0 : 2, `${day} 23:00`);
  }
});

test('cancelled orders count on the day they were cancelled and add no money or deliveries', async () => {
  // Placed before midnight, cancelled after it, when a rider already had the order.
  await seed({ placed: '2026-12-06T23:55', food: 90000, fee: 10000, rider: kasun, cancelled: '2026-12-07T00:05', cancelledBy: Role.ADMIN });
  await seed({ placed: '2026-12-07T12:00', food: 50000, fee: 10000, cancelled: '2026-12-07T12:02' });
  await seed({ placed: '2026-12-07T13:00', food: 30000, fee: 10000, rider: nimal, delivered: '2026-12-07T13:30' });

  const before = (await summary(admin, '2026-12-06')).body.data.summary;
  assert.deepEqual([before.volume.placed, before.volume.cancelled, before.volume.cancellationRate], [1, 0, 0]);

  const s = (await summary(admin, '2026-12-07')).body.data.summary;
  assert.deepEqual(totals(s), { placed: 2, delivered: 1, cancelled: 2, food: 30000, fees: 10000, collected: 40000, outstanding: 0 });
  assert.deepEqual(s.volume.cancelledByRole, { customer: 1, admin: 1 });
  assert.deepEqual(s.riders.map((r: any) => r.riderName), ['Nimal']);
  assert.equal(s.money.averageOrderValue, 40000);
});

test('an unpaid delivered order is outstanding until its cash is collected, on the collection day', async () => {
  await seed({ placed: '2026-12-07T12:00', food: 80000, fee: 10000, rider: nimal, delivered: '2026-12-07T12:30' });
  const late = await seed({ placed: '2026-12-07T23:20', food: 40000, fee: 10000, rider: kasun, delivered: '2026-12-07T23:58', collected: null });

  const unpaid = (await summary(admin, '2026-12-07')).body.data.summary;
  assert.deepEqual(totals(unpaid), { placed: 2, delivered: 2, cancelled: 0, food: 120000, fees: 20000, collected: 90000, outstanding: 50000 });
  // The missing cash shows as outstanding, not as a mismatch.
  assert.deepEqual([unpaid.reconciliation.ordersChecked, unpaid.reconciliation.ok], [1, true]);

  await OrderModel.updateOne(
    { _id: late._id },
    { $set: { 'payment.status': PaymentStatus.COLLECTED, 'payment.amountCollected': 50000, 'payment.collectedAt': lk('2026-12-08T00:02') } },
  );
  const range = (await summary(admin, '2026-12-07', '2026-12-08')).body.data;
  const [next, day] = range.daily;
  assert.deepEqual([day.money.codCollected, day.money.codOutstanding], [90000, 0]);
  assert.deepEqual([next.volume.delivered, next.money.grossFoodValue, next.money.codCollected], [0, 0, 50000]);
  assert.deepEqual([range.summary.reconciliation.ordersChecked, range.summary.reconciliation.ok], [2, true]);
  assert.equal(range.summary.money.codCollected, 140000);
});

test('daily rows add up to the range total across a month and year end', async () => {
  await seed({ placed: '2026-12-31T12:00', food: 100000, fee: 15000, rider: kasun, delivered: '2026-12-31T12:40' });
  await seed({ placed: '2026-12-31T23:40', food: 60000, fee: 10000, rider: nimal, delivered: '2027-01-01T00:10' });
  await seed({ placed: '2026-12-31T23:58', food: 20000, fee: 10000, cancelled: '2027-01-01T00:01' });
  await seed({ placed: '2027-01-01T19:00', food: 45050, fee: 12500, rider: kasun, delivered: '2027-01-01T19:50', collected: null });
  await seed({ placed: '2027-01-02T08:00', food: 33333, fee: 10000, rider: nimal, delivered: '2027-01-02T08:20', collectedAt: '2027-01-02T08:19' });
  // Outside the range on both sides.
  await seed({ placed: '2026-12-30T23:00', food: 999900, fee: 10000, rider: kasun, delivered: '2026-12-30T23:30' });
  await seed({ placed: '2027-01-03T00:00', food: 999900, fee: 10000, rider: kasun, delivered: '2027-01-03T00:30' });

  const { summary: s, daily, placedByHour } = (await summary(admin, '2026-12-31', '2027-01-02')).body.data;
  const expected = { placed: 5, delivered: 4, cancelled: 1, food: 238383, fees: 47500, collected: 228333, outstanding: 57550 };
  assert.deepEqual(totals(s), expected);
  assert.deepEqual(daily.map((d: any) => [d.from, d.volume.placed, d.volume.delivered]), [
    ['2027-01-02', 1, 1],
    ['2027-01-01', 1, 2],
    ['2026-12-31', 3, 1],
  ]);
  const added = daily.map(totals).reduce((sum: any, d: any) => Object.fromEntries(Object.keys(sum).map(k => [k, sum[k] + d[k]])));
  assert.deepEqual(added, expected);
  assert.equal(placedByHour.reduce((a: number, b: number) => a + b), expected.placed);
  assert.equal(s.riders.reduce((n: number, r: any) => n + r.delivered, 0), expected.delivered);
});

test('giving an order to another rider counts as a reassignment, the first assignment does not', async () => {
  await UserModel.updateMany({ role: Role.RIDER }, { $set: { 'rider.isAvailable': true } });
  const order = await seed({ placed: '2026-12-06T23:50', food: 40000, fee: 10000 });
  const assign = (body: object) => api.call(admin, 'PATCH', `/admin/orders/${order._id}/assign`, body);
  assert.equal((await assign({ riderId: String(kasun._id), expectedStatus: 'pending' })).status, 200);
  const change = { riderId: String(nimal._id), expectedStatus: 'accepted', expectedRiderId: String(kasun._id), reason: 'Bike broke down' };
  assert.equal((await assign(change)).status, 200);
  // The order has already moved, so repeating the request is refused and must not count.
  assert.equal((await assign(change)).status, 409);
  // Both happened just now; move them to a fixed day.
  await AuditLogModel.updateMany({}, { $set: { at: lk('2026-12-07T00:10') } });

  const { summary: s, daily } = (await summary(admin, '2026-12-06', '2026-12-07')).body.data;
  assert.equal(s.performance.reassignments, 1);
  assert.deepEqual(daily.map((d: any) => [d.from, d.performance.reassignments]), [['2026-12-07', 1], ['2026-12-06', 0]]);
});

test('invalid ranges are rejected with 422', async () => {
  for (const [from, to] of [['2026-12-08', '2026-12-07'], ['2026-02-30', '2026-03-01'], ['2026-01-01', '2026-12-31'], ['today', 'today']]) {
    assert.equal((await summary(admin, from!, to)).status, 422, `${from}..${to}`);
  }
  assert.equal((await api.call(admin, 'GET', '/admin/reports/summary')).status, 422);
});

test('CSV export matches the report, is admin only and is audited', async () => {
  await seedWorkedExample();
  const path = (table: string, from = '2026-12-06') => `/admin/reports/export?from=${from}&to=2026-12-07&table=${table}`;
  assert.equal((await api.call(null, 'GET', path('daily'))).status, 401);
  assert.equal((await api.call(customer, 'GET', path('daily'))).status, 403);
  assert.equal((await api.call(admin, 'GET', path('customers'))).status, 422);
  assert.equal((await api.call(admin, 'GET', path('daily', '2026-12-08'))).status, 422);
  assert.equal(await AuditLogModel.countDocuments(), 0);

  const daily = await api.call(admin, 'GET', path('daily'));
  assert.equal(daily.status, 200);
  assert.match(daily.headers.get('content-type')!, /^text\/csv/);
  assert.equal(daily.headers.get('content-disposition'), 'attachment; filename="uni-deliver-daily-2026-12-06-to-2026-12-07.csv"');
  const lines = (daily.body as string).trim().split('\r\n');
  assert.equal(lines[1], '2026-12-07,4,3,1,2400,350,2750,0,35,100');
  assert.equal(lines[2], '2026-12-06,1,0,0,0,0,0,0,,');
  assert.equal(lines[3], 'Total,5,3,1,2400,350,2750,0,35,100');

  const riders = (await api.call(admin, 'GET', path('riders'))).body as string;
  assert.ok(riders.includes('Kasun,2,') && riders.includes('Nimal,1,'));
  for (const text of [daily.body, riders]) assert.ok(!text.includes(customer.name) && !text.includes(customer.phone));

  const audit = await AuditLogModel.find().sort({ _id: 1 }).lean();
  assert.deepEqual(audit.map(a => [a.action, a.entityId, String(a.actorId)]), [
    ['report.export', 'daily:2026-12-06:2026-12-07', String(admin._id)],
    ['report.export', 'riders:2026-12-06:2026-12-07', String(admin._id)],
  ]);
});
