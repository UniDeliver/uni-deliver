import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import {
  AccountStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Role,
} from '@unideliver/shared';
import { ApiHarness } from './api-harness';
import { AuthService } from '../modules/auth/auth.service';
import { OrderModel } from '../models/order.model';
import { UserModel } from '../models/user.model';
import { hashCode, hashPassword } from '../utils/password';

const harness = new ApiHarness();
let admin: Awaited<ReturnType<ApiHarness['user']>>;
let customer: Awaited<ReturnType<ApiHarness['user']>>;

function createDeliveryOrder(
  riderId: mongoose.Types.ObjectId,
  customerId: mongoose.Types.ObjectId,
  status: OrderStatus,
) {
  return OrderModel.create({
    orderNo: `TEST-${new mongoose.Types.ObjectId()}`,
    customerId,
    restaurantId: new mongoose.Types.ObjectId(),
    restaurantName: 'Test Restaurant',
    riderId,
    items: [{
      menuItemId: new mongoose.Types.ObjectId(),
      name: 'Test item',
      unitPrice: 100,
      quantity: 1,
      subtotal: 100,
    }],
    pricing: { itemsSubtotal: 100, deliveryFee: 0, total: 100 },
    deliveryAddress: {
      label: 'Home',
      zoneName: 'Test zone',
      addressLine1: '1 Test Road',
    },
    status,
    payment: {
      method: PaymentMethod.COD,
      status: PaymentStatus.UNPAID,
      expected: 100,
      amountCollected: null,
      collectedAt: null,
    },
    idempotencyKey: String(new mongoose.Types.ObjectId()),
    requestFingerprint: 'test-fingerprint',
  });
}

before(async () => {
  await harness.start('rider_account_rules');
});

beforeEach(async () => {
  await harness.clear();
  admin = await harness.user(Role.ADMIN, 'Rider Rules Admin');
  customer = await harness.user(Role.CUSTOMER, 'Rider Rules Customer');
});

after(async () => {
  await harness.stop();
});

test('suspended riders cannot receive password or Firebase sessions, while customer login remains unchanged', async () => {
  const password = 'TestPassword123!';
  const rider = await harness.user(Role.RIDER, 'Suspended Rider', AccountStatus.SUSPENDED);
  rider.passwordHash = await hashPassword(password);
  rider.passwordReset = {
    codeHash: hashCode('123456'),
    expiresAt: new Date(Date.now() + 60_000),
    attempts: 0,
  };
  rider.firebaseUid = 'suspended-rider-uid';
  await rider.save();

  const login = await harness.call(null, 'POST', '/auth/login', {
    identifier: rider.phone,
    password,
  });
  assert.equal(login.status, 403);
  assert.equal(login.body.error.code, 'ACCOUNT_SUSPENDED');
  assert.equal(login.body.data, undefined);
  assert.throws(
    () => AuthService.issueToken(rider),
    error => (error as { code?: string }).code === 'ACCOUNT_SUSPENDED',
  );

  const reset = await harness.call(null, 'POST', '/auth/password/reset', {
    identifier: rider.phone,
    code: '123456',
    newPassword: 'AnotherPassword123!',
    confirmPassword: 'AnotherPassword123!',
  });
  assert.equal(reset.status, 403);
  assert.equal(reset.body.error.code, 'ACCOUNT_SUSPENDED');
  assert.equal(reset.body.data, undefined);

  await assert.rejects(
    AuthService.handleSession({ uid: 'suspended-rider-uid' }),
    error => (error as { code?: string }).code === 'ACCOUNT_SUSPENDED',
  );

  customer.passwordHash = await hashPassword(password);
  await customer.save();
  const customerLogin = await harness.call(null, 'POST', '/auth/login', {
    identifier: customer.phone,
    password,
  });
  assert.equal(customerLogin.status, 200);
  assert.equal(typeof customerLogin.body.data.token, 'string');
});

test('Firebase phone linking cannot establish a session for a suspended rider', async () => {
  const rider = await harness.user(Role.RIDER, 'Suspended Rider Link', AccountStatus.SUSPENDED);

  await assert.rejects(
    AuthService.handleSession({
      uid: 'new-suspended-rider-uid',
      phone_number: rider.phone,
    }),
    error => (error as { code?: string }).code === 'ACCOUNT_SUSPENDED',
  );

  const unchanged = await UserModel.findById(rider._id);
  assert.equal(unchanged?.firebaseUid, null);
});

test('rider deactivation is rejected with active deliveries and does not reassign them', async () => {
  const rider = await harness.user(Role.RIDER, 'Rider With Deliveries');
  const activeStatuses = [
    OrderStatus.ACCEPTED,
    OrderStatus.PREPARING,
    OrderStatus.PICKED_UP,
    OrderStatus.OUT_FOR_DELIVERY,
  ];

  await Promise.all(
    activeStatuses.map(status => createDeliveryOrder(rider._id, customer._id, status)),
  );

  const response = await harness.call(admin, 'PATCH', `/admin/users/${rider._id}/status`, {
    status: AccountStatus.SUSPENDED,
  });
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'RIDER_HAS_ACTIVE_DELIVERIES');
  assert.match(response.body.error.message, /complete all active deliveries/i);

  const unchangedRider = await UserModel.findById(rider._id);
  assert.equal(unchangedRider?.status, AccountStatus.ACTIVE);
  const unchangedOrders = await OrderModel.find({ riderId: rider._id });
  assert.equal(unchangedOrders.length, activeStatuses.length);
});

test('riders can be deactivated after all active deliveries are complete', async () => {
  const rider = await harness.user(Role.RIDER, 'Rider Without Active Deliveries');
  await createDeliveryOrder(rider._id, customer._id, OrderStatus.DELIVERED);

  const response = await harness.call(admin, 'PATCH', `/admin/users/${rider._id}/status`, {
    status: AccountStatus.SUSPENDED,
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.user.status, AccountStatus.SUSPENDED);
});
