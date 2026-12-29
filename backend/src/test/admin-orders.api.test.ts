import assert from 'node:assert/strict';
import { AddressInfo } from 'node:net';
import { createServer, Server } from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { after, before, beforeEach, test } from 'node:test';
import { AccountStatus, OrderStatus, PaymentStatus, Role } from '@unideliver/shared';
import app from '../app';
import { env } from '../config/env';
import { FeedbackModel } from '../models/feedback.model';
import { OrderModel } from '../models/order.model';
import { IUser, UserModel } from '../models/user.model';

let server: Server;
let baseUrl: string;
let admin: IUser;
let customer: IUser;
let rider: IUser;
let adminToken: string;
let customerToken: string;
let seq = 0;

const sign = (user: IUser) =>
  jwt.sign({ sub: String(user._id) }, env.JWT_SECRET, { issuer: 'unideliver-api', expiresIn: '5m' });

before(async () => {
  // Own database: node --test runs API test files in parallel, and they clear their collections.
  await mongoose.connect(env.MONGODB_URI, { dbName: `unideliver_test_admin_orders_${process.pid}` });
  await Promise.all([UserModel.init(), OrderModel.init(), FeedbackModel.init()]);
  server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/admin`;
});

beforeEach(async () => {
  await Promise.all([OrderModel.deleteMany({}), UserModel.deleteMany({}), FeedbackModel.deleteMany({})]);
  seq += 1;
  const user = (role: Role, n: number, name: string) =>
    UserModel.create({
      name,
      phone: `+94770${seq}${String(n).padStart(5, '0')}`,
      role,
      status: AccountStatus.ACTIVE,
      dropOffPoint: 'applied-sciences',
      addresses: [],
    });
  [admin, customer, rider] = await Promise.all([
    user(Role.ADMIN, 1, 'Ops Admin'),
    user(Role.CUSTOMER, 2, 'Kavindi Perera'),
    user(Role.RIDER, 3, 'Nimal Rider'),
  ]);
  adminToken = sign(admin);
  customerToken = sign(customer);
});

after(async () => {
  if (server?.listening) await new Promise<void>(r => server.close(() => r()));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

function get(path: string, token = adminToken) {
  return fetch(`${baseUrl}${path}`, { headers: { authorization: `Bearer ${token}` } });
}

let orderSeq = 0;
async function seedOrder(over: {
  status?: OrderStatus;
  placedAt?: Date;
  riderId?: mongoose.Types.ObjectId | null;
  collected?: boolean;
  history?: { status: OrderStatus; at: Date; byRole: Role }[];
} = {}) {
  orderSeq += 1;
  const placedAt = over.placedAt ?? new Date('2026-12-07T06:00:00Z');
  const status = over.status ?? OrderStatus.PENDING;
  const doc = await OrderModel.create({
    orderNo: `UD-20261207-${String(orderSeq).padStart(4, '0')}`,
    customerId: customer._id,
    restaurantId: new mongoose.Types.ObjectId(),
    restaurantName: 'Campus Kitchen',
    riderId: over.riderId ?? null,
    items: [{ menuItemId: new mongoose.Types.ObjectId(), name: 'Rice & curry', unitPrice: 40000, quantity: 2, subtotal: 80000 }],
    pricing: { itemsSubtotal: 80000, deliveryFee: 10000, total: 90000 },
    deliveryAddress: { label: 'Hostel', zoneName: 'Zone A', addressLine1: 'Block C' },
    status,
    statusHistory: over.history ?? [{ status: OrderStatus.PENDING, at: placedAt, byRole: Role.CUSTOMER }],
    payment: {
      expected: 90000,
      status: over.collected ? PaymentStatus.COLLECTED : PaymentStatus.UNPAID,
      amountCollected: over.collected ? 90000 : null,
      collectedAt: over.collected ? new Date(placedAt.getTime() + 35 * 60_000) : null,
    },
    idempotencyKey: `seed-${orderSeq}`,
    requestFingerprint: `fp-${orderSeq}`,
  });
  // placedAt is the createdAt timestamp; set it explicitly for date-filter tests.
  await OrderModel.collection.updateOne({ _id: doc._id }, { $set: { placedAt } });
  return doc;
}

test('admin order list requires an admin', async () => {
  assert.equal((await fetch(`${baseUrl}/orders`)).status, 401);
  assert.equal((await get('/orders', customerToken)).status, 403);
});

test('lists orders newest first with names, pagination and statusSince', async () => {
  const older = await seedOrder({ placedAt: new Date('2026-12-07T05:00:00Z') });
  const accepted = new Date('2026-12-07T06:04:00Z');
  await seedOrder({
    status: OrderStatus.ACCEPTED,
    riderId: rider._id as mongoose.Types.ObjectId,
    history: [
      { status: OrderStatus.PENDING, at: new Date('2026-12-07T06:00:00Z'), byRole: Role.CUSTOMER },
      { status: OrderStatus.ACCEPTED, at: accepted, byRole: Role.ADMIN },
    ],
  });

  const res = await get('/orders?limit=1');
  assert.equal(res.status, 200);
  const body = await res.json() as { data: any[]; meta: any };
  assert.deepEqual(body.meta, { page: 1, limit: 1, total: 2 });
  assert.equal(body.data.length, 1);
  const row = body.data[0];
  assert.equal(row.status, 'accepted');
  assert.equal(row.customerName, 'Kavindi Perera');
  assert.equal(row.riderName, 'Nimal Rider');
  assert.equal(row.zoneName, 'Zone A');
  assert.equal(row.total, 90000);
  assert.equal(row.statusSince, accepted.toISOString());

  const page2 = await (await get('/orders?limit=1&page=2')).json() as { data: any[] };
  assert.equal(page2.data[0].id, String(older._id));
});

test('filters by status list, payment, search and Colombo date range', async () => {
  await seedOrder({ status: OrderStatus.DELIVERED, collected: true });
  const cancelled = await seedOrder({ status: OrderStatus.CANCELLED });
  // 2026-12-06T19:00Z is 00:30 on 12-07 in Colombo.
  await seedOrder({ placedAt: new Date('2026-12-06T19:00:00Z') });
  // 2026-12-06T18:00Z is 23:30 on 12-06 in Colombo.
  await seedOrder({ placedAt: new Date('2026-12-06T18:00:00Z') });

  const total = async (qs: string) => ((await (await get(`/orders?${qs}`)).json()) as any).meta.total;
  assert.equal(await total('status=delivered,cancelled'), 2);
  assert.equal(await total('payment=collected'), 1);
  assert.equal(await total('payment=unpaid'), 2); // cancelled is not money owed
  assert.equal(await total('from=2026-12-07&to=2026-12-07'), 3);
  assert.equal(await total('from=2026-12-06&to=2026-12-06'), 1);
  assert.equal(await total('q=kavindi'), 4);
  assert.equal(await total(`q=${cancelled.orderNo.slice(-4)}`), 1);
  assert.equal(await total('q=nobody'), 0);
  assert.equal((await get('/orders?status=lost')).status, 422);
});

test('filters by rider, together with the other filters', async () => {
  const riderId = rider._id as mongoose.Types.ObjectId;
  const active = await seedOrder({ status: OrderStatus.ACCEPTED, riderId });
  await seedOrder({ status: OrderStatus.DELIVERED, riderId, collected: true });
  await seedOrder({ status: OrderStatus.ACCEPTED, riderId: new mongoose.Types.ObjectId() });
  await seedOrder();

  const list = async (qs: string) => (await (await get(`/orders?${qs}`)).json()) as { data: any[]; meta: any };
  const all = await list(`riderId=${riderId}`);
  assert.equal(all.meta.total, 2);
  assert.ok(all.data.every(o => o.riderName === 'Nimal Rider'));
  assert.deepEqual((await list(`riderId=${riderId}&status=accepted`)).data.map(o => o.id), [String(active._id)]);
  assert.equal((await list(`riderId=${new mongoose.Types.ObjectId()}`)).meta.total, 0);
  assert.equal((await get('/orders?riderId=not-an-id')).status, 422);
});

test('order detail masks phones and lists feedback tickets', async () => {
  const order = await seedOrder({ riderId: rider._id as mongoose.Types.ObjectId });
  await FeedbackModel.create({
    ticketNo: 'FB-20261207-0001',
    customerId: customer._id,
    orderId: order._id,
    kind: 'complaint',
    topic: 'late_delivery',
    message: 'The food came very late.',
    status: 'open',
    priority: 'normal',
    priorityRank: 1,
  });

  const res = await get(`/orders/${order._id}`);
  assert.equal(res.status, 200);
  const { data } = await res.json() as { data: any };
  assert.equal(data.items[0].name, 'Rice & curry');
  assert.equal(data.payment.expected, 90000);
  assert.deepEqual(data.feedbackTicketNos, ['FB-20261207-0001']);
  assert.ok(!data.customerPhoneMasked.includes(customer.phone.slice(5, -2)));
  assert.equal(data.customerPhoneMasked.slice(-2), customer.phone.slice(-2));
  assert.ok(data.riderPhoneMasked?.includes('*'));

  assert.equal((await get('/orders/not-an-id')).status, 404);
  assert.equal((await get(`/orders/${new mongoose.Types.ObjectId()}`)).status, 404);
});
