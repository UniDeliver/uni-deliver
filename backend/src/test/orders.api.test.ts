import assert from 'node:assert/strict';
import { AddressInfo } from 'node:net';
import { createServer, Server } from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { after, before, beforeEach, test } from 'node:test';
import { Role, AccountStatus, OrderStatus } from '@unideliver/shared';
import app from '../app';
import { env } from '../config/env';
import { OrderModel } from '../models/order.model';
import { IUser, UserModel } from '../models/user.model';

const ORDER_INPUT = {
  items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 2 }],
};

let server: Server;
let baseUrl: string;
let customer: IUser;
let token: string;
let customerSequence = 0;

before(async () => {
  await mongoose.connect(env.MONGODB_URI);
  await Promise.all([UserModel.init(), OrderModel.init()]);
  server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}/api/v1/orders`;
});

beforeEach(async () => {
  await OrderModel.deleteMany({});
  await UserModel.deleteMany({});
  customerSequence += 1;
  customer = await UserModel.create({
    phone: `+9477000${String(customerSequence).padStart(4, '0')}`,
    role: Role.CUSTOMER,
    status: AccountStatus.ACTIVE,
    dropOffPoint: 'applied-sciences',
    addresses: [],
  });
  token = jwt.sign(
    { sub: String(customer._id) },
    env.JWT_SECRET,
    { issuer: 'unideliver-api', expiresIn: '5m' },
  );
});

after(async () => {
  if (server?.listening) {
    await new Promise<void>((resolve, reject) => {
      server.close(error => (error ? reject(error) : resolve()));
    });
  }
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function createOrder(body: unknown, key: string) {
  return request(baseUrl, {
    method: 'POST',
    headers: { 'idempotency-key': key },
    body: JSON.stringify(body),
  });
}

function request(
  url: string,
  init: RequestInit = {},
  authToken = token,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('authorization', `Bearer ${authToken}`);
  headers.set('content-type', 'application/json');
  return fetch(url, {
    ...init,
    headers,
  });
}

async function createOtherCustomerToken(): Promise<string> {
  const other = await UserModel.create({
    phone: `+9477999${String(customerSequence + 1).padStart(4, '0')}`,
    role: Role.CUSTOMER,
    status: AccountStatus.ACTIVE,
    dropOffPoint: 'applied-sciences',
    addresses: [],
  });
  return jwt.sign({ sub: String(other._id) }, env.JWT_SECRET, { issuer: 'unideliver-api' });
}

test('checkout prices items and COD total from server adapters', async () => {
  const response = await createOrder(ORDER_INPUT, 'checkout-success');
  const body = await response.json() as { data: { id: string; pricing: { itemsSubtotal: number; deliveryFee: number; total: number }; payment: { method: string; status: string } } };

  assert.strictEqual(response.status, 201);
  assert.strictEqual(body.data.pricing.itemsSubtotal, 170000);
  assert.strictEqual(body.data.pricing.deliveryFee, 10000);
  assert.strictEqual(body.data.pricing.total, 180000);
  assert.deepStrictEqual(body.data.payment, {
    method: 'cod',
    status: 'unpaid',
    expected: 180000,
    amountCollected: null,
    collectedAt: null,
  });
});

test('checkout rejects client-supplied prices and totals', async () => {
  const response = await createOrder({
    ...ORDER_INPUT,
    items: [{ ...ORDER_INPUT.items[0], unitPrice: 1, subtotal: 2 }],
    total: 3,
  }, 'checkout-tampering');

  assert.strictEqual(response.status, 422);
  assert.strictEqual(await OrderModel.countDocuments({}), 0);
});

test('checkout rejects unavailable catalogue items', async () => {
  const response = await createOrder({
    items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0ff', quantity: 1 }],
  }, 'checkout-unavailable');

  assert.strictEqual(response.status, 409);
  assert.strictEqual(await OrderModel.countDocuments({}), 0);
});

test('concurrent retries with one key return one order; changed payload is rejected', async () => {
  const [first, retry] = await Promise.all([
    createOrder(ORDER_INPUT, 'checkout-concurrent'),
    createOrder(ORDER_INPUT, 'checkout-concurrent'),
  ]);
  const firstBody = await first.json() as { data: { id: string } };
  const retryBody = await retry.json() as { data: { id: string } };

  assert.strictEqual(firstBody.data.id, retryBody.data.id);
  assert.strictEqual(await OrderModel.countDocuments({}), 1);

  const changedPayload = await createOrder({
    items: [{ menuItemId: ORDER_INPUT.items[0].menuItemId, quantity: 1 }],
  }, 'checkout-concurrent');
  assert.strictEqual(changedPayload.status, 409);
  assert.strictEqual(await OrderModel.countDocuments({}), 1);
});

test('customer history and detail only return orders owned by the authenticated customer', async () => {
  const created = await createOrder(ORDER_INPUT, 'ownership-check');
  const createdBody = await created.json() as { data: { id: string } };
  const otherToken = await createOtherCustomerToken();

  const otherDetail = await request(`${baseUrl}/${createdBody.data.id}`, {}, otherToken);
  const otherHistory = await request(`${baseUrl}?page=1&limit=20`, {}, otherToken);
  const ownHistory = await request(`${baseUrl}?page=1&limit=20`);

  assert.strictEqual(otherDetail.status, 404);
  const otherHistoryBody = await otherHistory.json() as { data: { items: unknown[]; meta: { total: number } } };
  const ownHistoryBody = await ownHistory.json() as { data: { items: unknown[]; meta: { total: number } } };
  assert.strictEqual(otherHistoryBody.data.meta.total, 0);
  assert.strictEqual(ownHistoryBody.data.meta.total, 1);
});

test('cancellation is atomic and only succeeds while the order is pending', async () => {
  const created = await createOrder(ORDER_INPUT, 'cancel-pending');
  const createdBody = await created.json() as { data: { id: string } };

  const cancelled = await request(`${baseUrl}/${createdBody.data.id}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason: 'Customer changed plans' }),
  });
  const cancelledBody = await cancelled.json() as { data: { status: string; payment: { status: string }; cancellation: { reason?: string } } };
  assert.strictEqual(cancelled.status, 200);
  assert.strictEqual(cancelledBody.data.status, 'cancelled');
  assert.strictEqual(cancelledBody.data.payment.status, 'unpaid');
  assert.strictEqual(cancelledBody.data.cancellation.reason, 'Customer changed plans');

  const secondCancel = await request(`${baseUrl}/${createdBody.data.id}/cancel`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  assert.strictEqual(secondCancel.status, 409);

  const another = await createOrder(ORDER_INPUT, 'cancel-rider-race');
  const anotherBody = await another.json() as { data: { id: string } };
  const riderAcceptedOrder = await OrderModel.findById(anotherBody.data.id);
  assert.ok(riderAcceptedOrder);
  riderAcceptedOrder.status = OrderStatus.ACCEPTED;
  await riderAcceptedOrder.save();
  const cancellationAfterAcceptance = await request(`${baseUrl}/${anotherBody.data.id}/cancel`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  const unchanged = await OrderModel.findById(anotherBody.data.id).select('status');

  assert.strictEqual(cancellationAfterAcceptance.status, 409);
  assert.strictEqual(unchanged?.status, 'accepted');
});

test('a different customer cannot cancel an order', async () => {
  const created = await createOrder(ORDER_INPUT, 'cancel-ownership');
  const createdBody = await created.json() as { data: { id: string } };
  const otherToken = await createOtherCustomerToken();

  const response = await request(
    `${baseUrl}/${createdBody.data.id}/cancel`,
    {
      method: 'POST',
      body: JSON.stringify({ reason: 'Not my order' }),
    },
    otherToken,
  );
  const unchanged = await OrderModel.findById(createdBody.data.id).select('status cancellation');

  assert.strictEqual(response.status, 404);
  assert.strictEqual(unchanged?.status, OrderStatus.PENDING);
  assert.strictEqual(unchanged?.cancellation, null);
});

test('rider acceptance and customer cancellation cannot both win the pending-order race', async () => {
  const created = await createOrder(ORDER_INPUT, 'cancel-acceptance-race');
  const createdBody = await created.json() as { data: { id: string } };
  const orderId = createdBody.data.id;

  const [accepted, cancellationResponse] = await Promise.all([
    OrderModel.findOneAndUpdate(
      { _id: orderId, status: OrderStatus.PENDING },
      { $set: { status: OrderStatus.ACCEPTED } },
      { returnDocument: 'after' },
    ),
    request(`${baseUrl}/${orderId}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Customer changed plans' }),
    }),
  ]);
  const current = await OrderModel.findById(orderId).select('status');
  const cancellationWon = cancellationResponse.status === 200;

  assert.strictEqual(accepted !== null, !cancellationWon);
  assert.strictEqual(current?.status, cancellationWon ? OrderStatus.CANCELLED : OrderStatus.ACCEPTED);
});
