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

test('admin user list filters customers and riders by role and status and returns customer details', async () => {
  customer.email = 'customer@example.test';
  customer.addresses = [{
    label: 'Home',
    zoneId: new mongoose.Types.ObjectId(),
    addressLine1: '1 Test Road',
    isDefault: true,
  }];
  await customer.save();
  await harness.user(Role.CUSTOMER, 'Suspended Customer', AccountStatus.SUSPENDED);
  await harness.user(Role.RIDER, 'Active Rider');
  await harness.user(Role.RIDER, 'Suspended Rider', AccountStatus.SUSPENDED);

  const activeCustomers = await harness.call(
    admin,
    'GET',
    `/admin/users?role=${Role.CUSTOMER}&status=${AccountStatus.ACTIVE}`,
  );
  assert.equal(activeCustomers.status, 200);
  assert.equal(activeCustomers.body.meta.total, 1);
  assert.equal(activeCustomers.body.data[0].id, String(customer._id));
  assert.equal(activeCustomers.body.data[0].email, 'customer@example.test');
  assert.equal(activeCustomers.body.data[0].addresses[0].addressLine1, '1 Test Road');

  const suspendedCustomers = await harness.call(
    admin,
    'GET',
    `/admin/users?role=${Role.CUSTOMER}&status=${AccountStatus.SUSPENDED}`,
  );
  assert.equal(suspendedCustomers.status, 200);
  assert.equal(suspendedCustomers.body.meta.total, 1);
  assert.equal(suspendedCustomers.body.data[0].name, 'Suspended Customer');

  const activeRiders = await harness.call(
    admin,
    'GET',
    `/admin/users?role=${Role.RIDER}&status=${AccountStatus.ACTIVE}`,
  );
  assert.equal(activeRiders.status, 200);
  assert.equal(activeRiders.body.meta.total, 1);
  assert.equal(activeRiders.body.data[0].name, 'Active Rider');
});

test('customer status API activates and deactivates accounts and returns authorization errors', async () => {
  const path = `/admin/users/${customer._id}/status`;

  const unauthenticated = await harness.call(null, 'PATCH', path, {
    status: AccountStatus.SUSPENDED,
  });
  assert.equal(unauthenticated.status, 401);

  const forbidden = await harness.call(customer, 'PATCH', path, {
    status: AccountStatus.SUSPENDED,
  });
  assert.equal(forbidden.status, 403);

  const deactivated = await harness.call(admin, 'PATCH', path, {
    status: AccountStatus.SUSPENDED,
  });
  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.data.user.status, AccountStatus.SUSPENDED);
  assert.equal((await UserModel.findById(customer._id))?.status, AccountStatus.SUSPENDED);

  const activated = await harness.call(admin, 'PATCH', path, {
    status: AccountStatus.ACTIVE,
  });
  assert.equal(activated.status, 200);
  assert.equal(activated.body.data.user.status, AccountStatus.ACTIVE);
  assert.equal((await UserModel.findById(customer._id))?.status, AccountStatus.ACTIVE);
});

test('customer status API returns not-found and validation errors', async () => {
  const missing = await harness.call(
    admin,
    'PATCH',
    `/admin/users/${new mongoose.Types.ObjectId()}/status`,
    { status: AccountStatus.SUSPENDED },
  );
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');

  const invalid = await harness.call(admin, 'PATCH', `/admin/users/${customer._id}/status`, {
    status: 'blocked',
  });
  assert.equal(invalid.status, 422);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
});

test('admin can create riders and duplicate phone numbers return a conflict', async () => {
  const input = {
    name: 'New API Rider',
    phone: '+94771234567',
    vehicleNo: 'BIKE-1234',
  };
  const response = await harness.call(admin, 'POST', '/admin/riders', input);

  assert.equal(response.status, 201);
  assert.equal(response.body.data.rider.name, input.name);
  assert.equal(response.body.data.rider.role, Role.RIDER);
  assert.equal(response.body.data.rider.status, AccountStatus.ACTIVE);
  assert.deepEqual(response.body.data.rider.rider, {
    vehicleNo: input.vehicleNo,
    isAvailable: false,
  });

  const savedRider = await UserModel.findById(response.body.data.rider.id);
  assert.equal(savedRider?.phone, input.phone);
  assert.equal(savedRider?.role, Role.RIDER);

  const duplicate = await harness.call(admin, 'POST', '/admin/riders', input);
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'PHONE_ALREADY_EXISTS');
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

test('riders can be deactivated after active deliveries complete and later reactivated', async () => {
  const rider = await harness.user(Role.RIDER, 'Rider Without Active Deliveries');
  await createDeliveryOrder(rider._id, customer._id, OrderStatus.DELIVERED);

  const response = await harness.call(admin, 'PATCH', `/admin/users/${rider._id}/status`, {
    status: AccountStatus.SUSPENDED,
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.user.status, AccountStatus.SUSPENDED);

  const reactivated = await harness.call(admin, 'PATCH', `/admin/users/${rider._id}/status`, {
    status: AccountStatus.ACTIVE,
  });
  assert.equal(reactivated.status, 200);
  assert.equal(reactivated.body.data.user.status, AccountStatus.ACTIVE);
});
