import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import { AccountStatus, Role } from '@unideliver/shared';
import { ApiHarness } from './api-harness';

const harness = new ApiHarness();
let admin: Awaited<ReturnType<ApiHarness['user']>>;
let customer: Awaited<ReturnType<ApiHarness['user']>>;

before(async () => {
  await harness.start('rider_account_details');
});

beforeEach(async () => {
  await harness.clear();
  admin = await harness.user(Role.ADMIN, 'Rider Admin');
  customer = await harness.user(Role.CUSTOMER, 'Rider Customer');
});

after(async () => {
  await harness.stop();
});

test('admin can retrieve safe details for a suspended rider', async () => {
  const rider = await harness.user(Role.RIDER, 'Rider One', AccountStatus.SUSPENDED);
  rider.email = 'rider@example.test';
  rider.passwordHash = 'private-password-hash';
  rider.passwordReset = {
    codeHash: 'private-reset-hash',
    expiresAt: new Date('2030-01-01T00:00:00.000Z'),
    attempts: 1,
  };
  rider.firebaseUid = 'private-firebase-uid';
  rider.pushTokens = ['private-push-token'];
  rider.rider = { vehicleNo: 'BIKE-123', isAvailable: false };
  await rider.save();

  const response = await harness.call(admin, 'GET', `/admin/riders/${rider._id}`);

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data.rider, {
    id: String(rider._id),
    role: Role.RIDER,
    status: AccountStatus.SUSPENDED,
    name: 'Rider One',
    phone: rider.phone,
    email: 'rider@example.test',
    rider: { vehicleNo: 'BIKE-123', isAvailable: false },
    createdAt: rider.createdAt.toISOString(),
    updatedAt: rider.updatedAt.toISOString(),
  });

  const responseText = JSON.stringify(response.body);
  for (const secret of [
    'passwordHash',
    'passwordReset',
    'private-password-hash',
    'private-reset-hash',
    'firebaseUid',
    'private-firebase-uid',
    'pushTokens',
    'private-push-token',
  ]) {
    assert.ok(!responseText.includes(secret), `response must not expose ${secret}`);
  }
});

test('rider details require an admin and hide missing or non-rider accounts', async () => {
  const rider = await harness.user(Role.RIDER, 'Rider Two');
  const otherUser = await harness.user(Role.CUSTOMER, 'Not a Rider');
  const path = `/admin/riders/${rider._id}`;

  assert.equal((await harness.call(null, 'GET', path)).status, 401);
  assert.equal((await harness.call(customer, 'GET', path)).status, 403);

  const missing = await harness.call(admin, 'GET', `/admin/riders/${new mongoose.Types.ObjectId()}`);
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'NOT_FOUND');
  assert.equal(missing.body.error.message, 'Rider not found');

  const nonRider = await harness.call(admin, 'GET', `/admin/riders/${otherUser._id}`);
  assert.equal(nonRider.status, 404);
  assert.equal(nonRider.body.error.code, 'NOT_FOUND');
  assert.equal(nonRider.body.error.message, 'Rider not found');
});

test('rider details reject malformed IDs before querying MongoDB', async () => {
  const response = await harness.call(admin, 'GET', '/admin/riders/not-an-object-id');
  assert.equal(response.status, 422);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});
