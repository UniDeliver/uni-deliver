import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { AddressInfo } from 'node:net';
import { createServer, Server } from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose, { type ClientSession } from 'mongoose';
import { after, before, beforeEach, test } from 'node:test';
import {
  AccountStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Role,
} from '@unideliver/shared';
import app from '../app';
import { env } from '../config/env';
import { AuditService, type AuditEntry } from '../modules/audit/audit.service';
import { AuditLogModel } from '../models/audit-log.model';
import { OrderModel } from '../models/order.model';
import { IUser, UserModel } from '../models/user.model';
import { setRealtimeServer } from '../realtime/realtime.events';
import { assertIsolatedTestDatabase } from './test-database';

const ORDER_INPUT = {
  items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 2 }],
};

let server: Server;
let apiBaseUrl: string;
let baseUrl: string;
let customer: IUser;
let token: string;
let customerSequence = 0;

assertIsolatedTestDatabase(env.MONGODB_URI);

before(async () => {
  await mongoose.connect(env.MONGODB_URI);
  await Promise.all([UserModel.init(), OrderModel.init(), AuditLogModel.init()]);
  server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  apiBaseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  baseUrl = `${apiBaseUrl}/orders`;
});

beforeEach(async () => {
  await Promise.all([
    OrderModel.deleteMany({}),
    UserModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
  ]);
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
  authToken: string | null = token,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (authToken) headers.set('authorization', `Bearer ${authToken}`);
  else headers.delete('authorization');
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

async function createRider(
  status = AccountStatus.ACTIVE,
  isAvailable = true,
): Promise<IUser> {
  const suffix = randomBytes(5).toString('hex');
  return UserModel.create({
    phone: `+9477${suffix}`,
    role: Role.RIDER,
    status,
    name: `Rider ${suffix}`,
    rider: { vehicleNo: `BIKE-${suffix}`, isAvailable },
    addresses: [],
    pushTokens: [],
  });
}

async function createAdmin(): Promise<IUser> {
  const suffix = randomBytes(5).toString('hex');
  return UserModel.create({
    phone: `+9478${suffix}`,
    role: Role.ADMIN,
    status: AccountStatus.ACTIVE,
    name: `Admin ${suffix}`,
    addresses: [],
    pushTokens: [],
  });
}

function tokenFor(user: IUser): string {
  return jwt.sign({ sub: String(user._id) }, env.JWT_SECRET, { issuer: 'unideliver-api' });
}

async function createStoredOrder(
  status = OrderStatus.PENDING,
  riderId: mongoose.Types.ObjectId | null = null,
) {
  const placedAt = new Date();
  const statusHistory: {
    status: OrderStatus;
    at: Date;
    byRole: Role;
    byUserId: mongoose.Types.ObjectId;
  }[] = [{
    status: OrderStatus.PENDING,
    at: placedAt,
    byRole: Role.CUSTOMER,
    byUserId: customer._id,
  }];
  if (status !== OrderStatus.PENDING) {
    statusHistory.push({
      status,
      at: placedAt,
      byRole: riderId ? Role.RIDER : Role.ADMIN,
      byUserId: riderId ?? customer._id,
    });
  }
  const suffix = randomBytes(6).toString('hex');
  return OrderModel.create({
    orderNo: `UD-TEST-${suffix}`,
    customerId: customer._id,
    restaurantId: new mongoose.Types.ObjectId(),
    restaurantName: 'Campus Cafe',
    riderId,
    items: [{
      menuItemId: new mongoose.Types.ObjectId(),
      name: 'Tea',
      unitPrice: 100,
      quantity: 2,
      subtotal: 200,
    }],
    pricing: { itemsSubtotal: 200, deliveryFee: 50, total: 250 },
    deliveryAddress: {
      label: 'Campus',
      zoneName: 'Hostel B',
      addressLine1: 'Test address',
      instructions: 'Private test instruction',
    },
    status,
    statusHistory,
    payment: {
      method: PaymentMethod.COD,
      status: PaymentStatus.UNPAID,
      expected: 250,
      amountCollected: null,
      collectedAt: null,
    },
    cancellation: null,
    idempotencyKey: `test-${suffix}`,
    requestFingerprint: suffix,
  });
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

test('admin rider picker filters active availability and exposes only its allowlisted fields', async () => {
  const availableRider = await createRider();
  await createRider(AccountStatus.ACTIVE, false);
  await createRider(AccountStatus.SUSPENDED, true);
  await createStoredOrder(OrderStatus.ACCEPTED, availableRider._id);
  await createStoredOrder(OrderStatus.PICKED_UP, availableRider._id);
  await createStoredOrder(OrderStatus.DELIVERED, availableRider._id);
  const admin = await createAdmin();
  const endpoint = `${apiBaseUrl}/admin/riders?available=true`;

  assert.strictEqual((await request(endpoint, {}, null)).status, 401);
  assert.strictEqual((await request(endpoint)).status, 403);
  const response = await request(endpoint, {}, tokenFor(admin));
  const body = await response.json() as { data: { id: string; name: string; activeDeliveries: number }[] };

  assert.strictEqual(response.status, 200);
  assert.deepStrictEqual(body.data, [{
    id: String(availableRider._id),
    name: availableRider.name,
    activeDeliveries: 2,
  }]);
  assert.deepStrictEqual(Object.keys(body.data[0]).sort(), ['activeDeliveries', 'id', 'name']);
  assert.strictEqual((await request(`${apiBaseUrl}/admin/riders?available=maybe`, {}, tokenFor(admin))).status, 422);
});

test('admin assignment immediately accepts and audits the order', async () => {
  const rider = await createRider();
  const unavailableRider = await createRider(AccountStatus.ACTIVE, false);
  const admin = await createAdmin();
  const order = await createStoredOrder();
  const endpoint = `${apiBaseUrl}/admin/orders/${order.id}/assign`;
  const unavailable = await request(endpoint, {
    method: 'PATCH',
    body: JSON.stringify({
      riderId: String(unavailableRider._id),
      expectedStatus: OrderStatus.PENDING,
    }),
  }, tokenFor(admin));
  assert.strictEqual(unavailable.status, 409);

  const response = await request(endpoint, {
    method: 'PATCH',
    body: JSON.stringify({ riderId: String(rider._id), expectedStatus: OrderStatus.PENDING }),
  }, tokenFor(admin));

  assert.strictEqual(response.status, 200);
  const updated = await OrderModel.findById(order._id);
  assert.strictEqual(updated?.status, OrderStatus.ACCEPTED);
  assert.strictEqual(String(updated?.riderId), String(rider._id));
  assert.strictEqual(updated?.statusHistory.at(-1)?.byRole, Role.ADMIN);
  const audit = await AuditLogModel.findOne({ entityId: String(order._id) });
  assert.strictEqual(audit?.action, 'order.assign');
});

test('audit failure rolls back the assignment and audit write in the same transaction', async t => {
  const rider = await createRider();
  const admin = await createAdmin();
  const order = await createStoredOrder();
  const emitted: string[] = [];
  setRealtimeServer({
    to(_room: string) {
      return {
        emit(event: string) {
          emitted.push(event);
        },
      };
    },
  } as any);
  const originalRecord = AuditService.record;
  t.mock.method(AuditService, 'record', async (entry: AuditEntry, session?: ClientSession) => {
    assert.ok(session, 'assignment must pass its MongoDB session to AuditService');
    await originalRecord(entry, session);
    throw new Error('Simulated audit failure');
  });

  const response = await request(`${apiBaseUrl}/admin/orders/${order.id}/assign`, {
    method: 'PATCH',
    body: JSON.stringify({ riderId: String(rider._id), expectedStatus: OrderStatus.PENDING }),
  }, tokenFor(admin));

  assert.strictEqual(response.status, 500);
  const unchanged = await OrderModel.findById(order._id).select('status riderId');
  assert.strictEqual(unchanged?.status, OrderStatus.PENDING);
  assert.strictEqual(unchanged?.riderId, null);
  assert.strictEqual(await AuditLogModel.countDocuments({ entityId: String(order._id) }), 0);
  assert.deepStrictEqual(emitted, []);
  setRealtimeServer(null);
});

test('admin assignment racing rider acceptance has one winner and one conflict', async () => {
  const assignedRider = await createRider();
  const acceptingRider = await createRider();
  const admin = await createAdmin();
  const order = await createStoredOrder();

  const [adminResponse, riderResponse] = await Promise.all([
    request(`${apiBaseUrl}/admin/orders/${order.id}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({
        riderId: String(assignedRider._id),
        expectedStatus: OrderStatus.PENDING,
      }),
    }, tokenFor(admin)),
    request(`${apiBaseUrl}/rider/orders/${order.id}/accept`, { method: 'POST', body: '{}' }, tokenFor(acceptingRider)),
  ]);
  const statuses = [adminResponse.status, riderResponse.status].sort();
  assert.deepStrictEqual(statuses, [200, 409]);
  const current = await OrderModel.findById(order._id).select('status riderId');
  assert.strictEqual(current?.status, OrderStatus.ACCEPTED);
  assert.ok([String(assignedRider._id), String(acceptingRider._id)].includes(String(current?.riderId)));
  assert.strictEqual(await AuditLogModel.countDocuments({ entityId: String(order._id), action: 'order.assign' }), 1);
});

test('two riders racing to accept an order have one winner and one conflict', async () => {
  const firstRider = await createRider();
  const secondRider = await createRider();
  const suspendedRider = await createRider(AccountStatus.SUSPENDED);
  const order = await createStoredOrder();
  const endpoint = `${apiBaseUrl}/rider/orders/${order.id}/accept`;
  const unauthenticated = await request(endpoint, { method: 'POST', body: '{}' }, null);
  const customerAttempt = await request(endpoint, { method: 'POST', body: '{}' });
  const suspendedAttempt = await request(endpoint, { method: 'POST', body: '{}' }, tokenFor(suspendedRider));
  const clientIdentityAttempt = await request(endpoint, {
    method: 'POST',
    body: JSON.stringify({ riderId: String(firstRider._id) }),
  }, tokenFor(firstRider));
  assert.strictEqual(unauthenticated.status, 401);
  assert.strictEqual(customerAttempt.status, 403);
  assert.strictEqual(suspendedAttempt.status, 403);
  assert.strictEqual(clientIdentityAttempt.status, 422);

  const [first, second] = await Promise.all([
    request(endpoint, { method: 'POST', body: '{}' }, tokenFor(firstRider)),
    request(endpoint, { method: 'POST', body: '{}' }, tokenFor(secondRider)),
  ]);
  assert.deepStrictEqual([first.status, second.status].sort(), [200, 409]);
  const updated = await OrderModel.findById(order._id).select('status riderId');
  assert.strictEqual(updated?.status, OrderStatus.ACCEPTED);
  assert.ok([String(firstRider._id), String(secondRider._id)].includes(String(updated?.riderId)));
  assert.strictEqual(await AuditLogModel.countDocuments({ entityId: String(order._id), action: 'order.assign' }), 1);
});

test('rider acceptance and customer cancellation through their APIs cannot both win', async () => {
  const rider = await createRider();
  const order = await createStoredOrder();
  const [acceptResponse, cancelResponse] = await Promise.all([
    request(`${apiBaseUrl}/rider/orders/${order.id}/accept`, {
      method: 'POST',
      body: '{}',
    }, tokenFor(rider)),
    request(`${baseUrl}/${order.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Customer changed plans' }),
    }),
  ]);
  const accepted = acceptResponse.status === 200;
  assert.ok(accepted || cancelResponse.status === 200);
  assert.ok(accepted ? cancelResponse.status === 409 : acceptResponse.status === 409);

  const current = await OrderModel.findById(order._id).select('status riderId');
  assert.strictEqual(
    current?.status,
    accepted ? OrderStatus.ACCEPTED : OrderStatus.CANCELLED,
  );
  assert.strictEqual(accepted, Boolean(current?.riderId));
});

test('rider available and reject APIs preserve privacy and rejection persistence', async () => {
  const rider = await createRider();
  const otherRider = await createRider();
  const order = await createStoredOrder();
  const availableEndpoint = `${apiBaseUrl}/rider/orders/available`;

  assert.strictEqual((await request(availableEndpoint, {}, null)).status, 401);
  assert.strictEqual((await request(availableEndpoint)).status, 403);

  const initial = await request(availableEndpoint, {}, tokenFor(rider));
  const initialBody = await initial.json() as { data: { items: Record<string, unknown>[] } };
  assert.strictEqual(initial.status, 200);
  assert.strictEqual(initialBody.data.items.length, 1);
  assert.deepStrictEqual(
    Object.keys(initialBody.data.items[0]).sort(),
    ['deliveryFee', 'id', 'itemCount', 'orderNo', 'placedAt', 'restaurantId', 'restaurantName', 'total', 'zoneName'],
  );
  const serialized = JSON.stringify(initialBody.data);
  for (const privateValue of ['Test address', 'Private test instruction', 'customer', 'requestFingerprint']) {
    assert.strictEqual(serialized.includes(privateValue), false);
  }

  const rejectEndpoint = `${apiBaseUrl}/rider/orders/${order.id}/reject`;
  assert.strictEqual((await request(rejectEndpoint, { method: 'POST', body: '{}' }, tokenFor(rider))).status, 200);
  assert.strictEqual((await request(rejectEndpoint, { method: 'POST', body: '{}' }, tokenFor(rider))).status, 200);

  const afterReject = await request(availableEndpoint, {}, tokenFor(rider));
  const afterRejectBody = await afterReject.json() as { data: { items: unknown[] } };
  assert.strictEqual(afterRejectBody.data.items.length, 0);

  const otherAvailable = await request(availableEndpoint, {}, tokenFor(otherRider));
  const otherAvailableBody = await otherAvailable.json() as { data: { items: unknown[] } };
  assert.strictEqual(otherAvailableBody.data.items.length, 1);

  const unavailableRider = await createRider(AccountStatus.ACTIVE, false);
  const unavailableList = await request(availableEndpoint, {}, tokenFor(unavailableRider));
  const unavailableListBody = await unavailableList.json() as { error: { code: string } };
  assert.strictEqual(unavailableList.status, 409);
  assert.strictEqual(unavailableListBody.error.code, 'RIDER_NOT_ELIGIBLE');

  const unavailableAccept = await request(
    `${apiBaseUrl}/rider/orders/${order.id}/accept`,
    { method: 'POST', body: '{}' },
    tokenFor(unavailableRider),
  );
  const unavailableAcceptBody = await unavailableAccept.json() as { error: { code: string } };
  assert.strictEqual(unavailableAccept.status, 409);
  assert.strictEqual(unavailableAcceptBody.error.code, 'RIDER_NOT_ELIGIBLE');
  const unchangedOrder = await OrderModel.findById(order._id).select('status riderId');
  assert.strictEqual(unchangedOrder?.status, OrderStatus.PENDING);
  assert.strictEqual(unchangedOrder?.riderId, null);

  const suspendedRider = await createRider(AccountStatus.SUSPENDED);
  assert.strictEqual(
    (await request(availableEndpoint, {}, tokenFor(suspendedRider))).status,
    403,
  );
  assert.strictEqual(
    (await request(`${apiBaseUrl}/rider/orders/${order.id}/accept`, {
      method: 'POST',
      body: '{}',
    }, tokenFor(suspendedRider))).status,
    403,
  );

  assert.strictEqual(
    (await request(`${apiBaseUrl}/rider/orders/${order.id}/accept`, {
      method: 'POST',
      body: '{}',
    })).status,
    403,
  );
});

test('rider active APIs expose only the assigned rider and a safe delivery projection', async () => {
  const rider = await createRider();
  const otherRider = await createRider();
  const order = await createStoredOrder(OrderStatus.ACCEPTED, rider._id);
  const activeEndpoint = `${apiBaseUrl}/rider/orders/active`;

  const ownList = await request(activeEndpoint, {}, tokenFor(rider));
  const ownBody = await ownList.json() as { data: { items: Record<string, unknown>[] } };
  assert.strictEqual(ownList.status, 200);
  assert.strictEqual(ownBody.data.items.length, 1);

  const serialized = JSON.stringify(ownBody.data);
  for (const privateKey of ['customerId', 'idempotencyKey', 'requestFingerprint']) {
    assert.strictEqual(serialized.includes(privateKey), false);
  }

  assert.strictEqual((await request(`${apiBaseUrl}/rider/orders/${order.id}`, {}, tokenFor(otherRider))).status, 404);
  const detail = await request(`${apiBaseUrl}/rider/orders/${order.id}`, {}, tokenFor(rider));
  const detailBody = await detail.json() as { data: Record<string, unknown> };
  assert.strictEqual(detail.status, 200);
  assert.strictEqual(Object.hasOwn(detailBody.data, 'customerId'), false);
  assert.strictEqual(Object.hasOwn(detailBody.data, 'idempotencyKey'), false);
});

test('successful assignment mutations emit realtime events but stale mutations do not', async () => {
  const emitted: { event: string; payload: unknown }[] = [];
  const fakeServer = {
    to(_room: string) {
      return {
        emit(event: string, payload: unknown) {
          emitted.push({ event, payload });
        },
      };
    },
  };
  setRealtimeServer(fakeServer as any);

  const admin = await createAdmin();
  const adminRider = await createRider();
  const initialOrder = await createStoredOrder();
  const initialResponse = await request(
    `${apiBaseUrl}/admin/orders/${initialOrder.id}/assign`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        riderId: String(adminRider._id),
        expectedStatus: OrderStatus.PENDING,
      }),
    },
    tokenFor(admin),
  );
  assert.strictEqual(initialResponse.status, 200);
  assert.ok(emitted.some(entry => entry.event === 'order:updated'));
  assert.ok(emitted.some(entry => entry.event === 'order:taken'));
  const afterInitialAssignment = emitted.length;

  const staleAdminResponse = await request(
    `${apiBaseUrl}/admin/orders/${initialOrder.id}/assign`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        riderId: String(adminRider._id),
        expectedStatus: OrderStatus.PENDING,
      }),
    },
    tokenFor(admin),
  );
  assert.strictEqual(staleAdminResponse.status, 409);
  assert.strictEqual(emitted.length, afterInitialAssignment);

  emitted.length = 0;
  const acceptingRider = await createRider();
  const acceptedOrder = await createStoredOrder();
  const acceptResponse = await request(
    `${apiBaseUrl}/rider/orders/${acceptedOrder.id}/accept`,
    { method: 'POST', body: '{}' },
    tokenFor(acceptingRider),
  );
  assert.strictEqual(acceptResponse.status, 200);
  assert.ok(emitted.some(entry => entry.event === 'order:updated'));
  assert.ok(emitted.some(entry => entry.event === 'order:taken'));

  emitted.length = 0;
  const originalRider = await createRider();
  const replacementRider = await createRider();
  const reassignedOrder = await createStoredOrder(OrderStatus.PREPARING, originalRider._id);
  const reassignmentInput = {
    riderId: String(replacementRider._id),
    expectedStatus: OrderStatus.PREPARING,
    expectedRiderId: String(originalRider._id),
    reason: 'Original rider became unavailable',
  };
  const reassignmentResponse = await request(
    `${apiBaseUrl}/admin/orders/${reassignedOrder.id}/assign`,
    { method: 'PATCH', body: JSON.stringify(reassignmentInput) },
    tokenFor(admin),
  );
  assert.strictEqual(reassignmentResponse.status, 200);
  assert.ok(emitted.some(entry => entry.event === 'order:updated'));
  assert.ok(emitted.some(entry => entry.event === 'order:taken'));
  const afterReassignment = emitted.length;

  const staleReassignment = await request(
    `${apiBaseUrl}/admin/orders/${reassignedOrder.id}/assign`,
    { method: 'PATCH', body: JSON.stringify(reassignmentInput) },
    tokenFor(admin),
  );
  assert.strictEqual(staleReassignment.status, 409);
  assert.strictEqual(emitted.length, afterReassignment);
  setRealtimeServer(null);
});

test('reassignment preserves status, checks the expected rider and audits the reason', async () => {
  const originalRider = await createRider();
  const replacementRider = await createRider();
  const admin = await createAdmin();
  const order = await createStoredOrder(OrderStatus.PREPARING, originalRider._id);
  const endpoint = `${apiBaseUrl}/admin/orders/${order.id}/assign`;
  const validInput = {
    riderId: String(replacementRider._id),
    expectedStatus: OrderStatus.PREPARING,
    expectedRiderId: String(originalRider._id),
    reason: 'Original rider became unavailable',
  };

  const reassigned = await request(endpoint, {
    method: 'PATCH',
    body: JSON.stringify(validInput),
  }, tokenFor(admin));
  assert.strictEqual(reassigned.status, 200);
  const updated = await OrderModel.findById(order._id);
  assert.strictEqual(updated?.status, OrderStatus.PREPARING);
  assert.strictEqual(String(updated?.riderId), String(replacementRider._id));
  const audit = await AuditLogModel.findOne({ entityId: String(order._id), action: 'order.reassign' });
  assert.strictEqual(audit?.after?.reason, validInput.reason);

  const stale = await request(endpoint, {
    method: 'PATCH',
    body: JSON.stringify(validInput),
  }, tokenFor(admin));
  assert.strictEqual(stale.status, 409);
  assert.strictEqual(String((await OrderModel.findById(order._id))?.riderId), String(replacementRider._id));
});

test('rider status update requires recorded COD collection before delivery completion', async () => {
  const rider = await createRider();
  const otherRider = await createRider();
  const order = await createStoredOrder(OrderStatus.OUT_FOR_DELIVERY, rider._id);
  const endpoint = `${apiBaseUrl}/rider/orders/${order.id}/status`;
  const input = {
    status: OrderStatus.DELIVERED,
    expectedStatus: OrderStatus.OUT_FOR_DELIVERY,
  };

  const wrongOwner = await request(endpoint, {
    method: 'PATCH',
    body: JSON.stringify(input),
  }, tokenFor(otherRider));
  assert.strictEqual(wrongOwner.status, 404);

  const invalidTransition = await request(endpoint, {
    method: 'PATCH',
    body: JSON.stringify({
      status: OrderStatus.PREPARING,
      expectedStatus: OrderStatus.OUT_FOR_DELIVERY,
    }),
  }, tokenFor(rider));
  assert.strictEqual(invalidTransition.status, 409);

  const unpaidDelivery = await request(endpoint, {
    method: 'PATCH',
    body: JSON.stringify(input),
  }, tokenFor(rider));
  assert.strictEqual(unpaidDelivery.status, 409);
  const stillInProgress = await OrderModel.findById(order._id);
  assert.strictEqual(stillInProgress?.status, OrderStatus.OUT_FOR_DELIVERY);
  assert.strictEqual(stillInProgress?.payment.status, PaymentStatus.UNPAID);
  assert.strictEqual(stillInProgress?.payment.amountCollected, null);

  await OrderModel.updateOne(
    { _id: order._id },
    {
      $set: {
        'payment.status': PaymentStatus.COLLECTED,
        'payment.amountCollected': order.payment.expected,
        'payment.collectedAt': new Date(),
      },
    },
  );
  const delivered = await request(endpoint, {
    method: 'PATCH',
    body: JSON.stringify(input),
  }, tokenFor(rider));
  assert.strictEqual(delivered.status, 200);
  const updated = await OrderModel.findById(order._id);
  assert.strictEqual(updated?.status, OrderStatus.DELIVERED);
  assert.strictEqual(updated?.payment.status, PaymentStatus.COLLECTED);
  assert.strictEqual(updated?.payment.amountCollected, order.payment.expected);
  assert.strictEqual(updated?.statusHistory.at(-1)?.status, OrderStatus.DELIVERED);

  const stale = await request(endpoint, {
    method: 'PATCH',
    body: JSON.stringify(input),
  }, tokenFor(rider));
  assert.strictEqual(stale.status, 409);
});
