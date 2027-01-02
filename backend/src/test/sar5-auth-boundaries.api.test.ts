import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { AccountStatus, DROP_OFF_POINTS, Role } from '@unideliver/shared';
import { ApiHarness } from './api-harness';
import { env } from '../config/env';
import { UserModel } from '../models/user.model';
import { hashCode, hashPassword } from '../utils/password';

const harness = new ApiHarness();

test.before(async () => {
  await harness.start('sar5_auth_boundaries');
});

test.after(async () => {
  await harness.stop();
});

test.beforeEach(async () => {
  await harness.clear();
});

test('SAR-5: rejects missing, malformed, wrong-secret, wrong-issuer, and expired JWTs', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'Token Boundary Student');

  // Missing Authorization header
  const missing = await harness.call(null, 'GET', '/auth/me');
  assert.equal(missing.status, 401);

  // Malformed token
  const malformed = await harness.call(null, 'GET', '/auth/me', undefined, {
    Authorization: 'Bearer not-a-valid-jwt',
  });
  assert.equal(malformed.status, 401);

  // Wrong signing secret
  const wrongSecret = jwt.sign({ sub: String(customer._id) }, 'totally-wrong-secret-key', {
    issuer: 'unideliver-api',
    expiresIn: '5m',
  });
  const wrongSecretRes = await harness.call(null, 'GET', '/auth/me', undefined, {
    Authorization: `Bearer ${wrongSecret}`,
  });
  assert.equal(wrongSecretRes.status, 401);

  // Wrong issuer
  const wrongIssuer = jwt.sign({ sub: String(customer._id) }, env.JWT_SECRET, {
    issuer: 'other-issuer',
    expiresIn: '5m',
  });
  const wrongIssuerRes = await harness.call(null, 'GET', '/auth/me', undefined, {
    Authorization: `Bearer ${wrongIssuer}`,
  });
  assert.equal(wrongIssuerRes.status, 401);

  // Expired JWT
  const expired = jwt.sign({ sub: String(customer._id) }, env.JWT_SECRET, {
    issuer: 'unideliver-api',
    expiresIn: -10,
  });
  const expiredRes = await harness.call(null, 'GET', '/auth/me', undefined, {
    Authorization: `Bearer ${expired}`,
  });
  assert.equal(expiredRes.status, 401);
});

test('SAR-5: blocks signup role escalation, duplicate accounts, and wrong passwords', async () => {
  // Attempt to self-register as admin with suspended status
  const regRes = await harness.call(null, 'POST', '/auth/register', {
    name: 'Escalation Tester',
    email: 'escalate@sab.ac.lk',
    phone: '+94778880001',
    password: 'StrongPassword123!',
    confirmPassword: 'StrongPassword123!',
    acceptTerms: true,
    dropOffPoint: DROP_OFF_POINTS[0].id,
    role: Role.ADMIN,
    status: AccountStatus.SUSPENDED,
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.body.data.user.role, Role.CUSTOMER);
  assert.equal(regRes.body.data.user.status, AccountStatus.ACTIVE);

  const saved = await UserModel.findOne({ email: 'escalate@sab.ac.lk' });
  assert.equal(saved?.role, Role.CUSTOMER);
  assert.equal(saved?.status, AccountStatus.ACTIVE);

  // Duplicate registration rejected
  const dupRes = await harness.call(null, 'POST', '/auth/register', {
    name: 'Duplicate User',
    email: 'escalate@sab.ac.lk',
    phone: '+94778880001',
    password: 'StrongPassword123!',
    confirmPassword: 'StrongPassword123!',
    acceptTerms: true,
    dropOffPoint: DROP_OFF_POINTS[1]?.id ?? DROP_OFF_POINTS[0].id,
  });
  assert.equal(dupRes.status, 409);

  // Wrong password rejected with 401
  const wrongPw = await harness.call(null, 'POST', '/auth/login', {
    identifier: 'escalate@sab.ac.lk',
    password: 'WrongPassword999!',
  });
  assert.equal(wrongPw.status, 401);
});

test('SAR-5: suspended customer accounts are blocked from protected mutations while /auth/me reports suspended status', async () => {
  const suspended = await harness.user(Role.CUSTOMER, 'Suspended Student', AccountStatus.SUSPENDED);

  // /auth/me still returns the suspended status so mobile routes to /account-suspended
  const meRes = await harness.call(suspended, 'GET', '/auth/me');
  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.data.user.status, AccountStatus.SUSPENDED);

  // Protected customer endpoints reject suspended accounts with 403 ACCOUNT_SUSPENDED
  const profileRes = await harness.call(suspended, 'PATCH', '/users/me', {
    name: 'Should Not Update',
  });
  assert.equal(profileRes.status, 403);
  assert.equal(profileRes.body.error.code, 'ACCOUNT_SUSPENDED');

  const addrRes = await harness.call(suspended, 'POST', '/users/me/addresses', {
    label: 'Blocked Spot',
    addressLine1: 'Hostel A Room 1',
  });
  assert.equal(addrRes.status, 403);
  assert.equal(addrRes.body.error.code, 'ACCOUNT_SUSPENDED');

  const orderRes = await harness.call(
    suspended,
    'POST',
    '/orders',
    { items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 1 }] },
    { 'Idempotency-Key': 'sar5-suspended-order-001' },
  );
  assert.equal(orderRes.status, 403);
  assert.equal(orderRes.body.error.code, 'ACCOUNT_SUSPENDED');
});

test('SAR-5: isolates cross-user addresses, blocks profile role tampering, and enforces role route guards', async () => {
  const alice = await harness.user(Role.CUSTOMER, 'Alice Boundary');
  const bob = await harness.user(Role.CUSTOMER, 'Bob Boundary');

  const bobAddr = await harness.call(bob, 'POST', '/users/me/addresses', {
    label: 'Bob Hostel',
    addressLine1: 'Hostel D Room 10',
    instructions: 'Ring bell',
  });
  assert.equal(bobAddr.status, 201);
  const bobAddrId = (bobAddr.body.data.user.addresses[0].id ?? bobAddr.body.data.user.addresses[0]._id) as string;
  assert.ok(bobAddrId);

  // Alice cannot update or delete Bob's saved address
  const crossPatch = await harness.call(alice, 'PATCH', `/users/me/addresses/${bobAddrId}`, {
    label: 'Hijacked',
  });
  assert.equal(crossPatch.status, 404);

  const crossDelete = await harness.call(alice, 'DELETE', `/users/me/addresses/${bobAddrId}`);
  assert.equal(crossDelete.status, 404);

  // Alice cannot escalate her own role via PATCH /users/me
  const rolePatch = await harness.call(alice, 'PATCH', '/users/me', {
    name: 'Alice Updated',
    role: Role.ADMIN,
  });
  assert.equal(rolePatch.status, 200);
  assert.equal(rolePatch.body.data.user.role, Role.CUSTOMER);
  const refreshedAlice = await UserModel.findById(alice._id);
  assert.equal(refreshedAlice?.role, Role.CUSTOMER);

  // Customer cannot access admin or rider routes
  const adminUsersRes = await harness.call(alice, 'GET', '/admin/users');
  assert.equal(adminUsersRes.status, 403);

  const riderAvailRes = await harness.call(alice, 'GET', '/rider/orders/available');
  assert.equal(riderAvailRes.status, 403);
});

test('SAR-5: password reset enforces 6-digit code validation and 5-attempt lockout', async () => {
  const user = await harness.user(Role.CUSTOMER, 'Reset Boundary Student');
  user.email = 'reset-sar5@sab.ac.lk';
  user.passwordHash = await hashPassword('InitialPass123!');
  user.passwordReset = {
    codeHash: hashCode('654321'),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    attempts: 0,
  };
  await user.save();

  // 5 wrong attempts exhaust and clear the reset code
  for (let i = 0; i < 5; i += 1) {
    const bad = await harness.call(null, 'POST', '/auth/password/reset', {
      identifier: 'reset-sar5@sab.ac.lk',
      code: '000000',
      newPassword: 'NewPassword123!',
      confirmPassword: 'NewPassword123!',
    });
    assert.equal(bad.status, 400);
  }

  // Even the real code is now rejected with 429 because max attempts (5) were exceeded
  const afterLockout = await harness.call(null, 'POST', '/auth/password/reset', {
    identifier: 'reset-sar5@sab.ac.lk',
    code: '654321',
    newPassword: 'NewPassword123!',
    confirmPassword: 'NewPassword123!',
  });
  assert.equal(afterLockout.status, 429);

  // Re-issue a fresh code and confirm successful reset + login with new password
  await UserModel.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordReset: {
          codeHash: hashCode('112233'),
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          attempts: 0,
        },
      },
    },
  );
  const okReset = await harness.call(null, 'POST', '/auth/password/reset', {
    identifier: 'reset-sar5@sab.ac.lk',
    code: '112233',
    newPassword: 'NewPassword123!',
    confirmPassword: 'NewPassword123!',
  });
  assert.equal(okReset.status, 200);
  assert.ok(okReset.body.data.token);

  const loginNew = await harness.call(null, 'POST', '/auth/login', {
    identifier: 'reset-sar5@sab.ac.lk',
    password: 'NewPassword123!',
  });
  assert.equal(loginNew.status, 200);
});
