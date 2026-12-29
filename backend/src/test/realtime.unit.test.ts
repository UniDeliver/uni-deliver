import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { AccountStatus, Role } from '@unideliver/shared';
import { realtimeRoomNames } from '../realtime/socket.server';

function testUser(role: Role, status = AccountStatus.ACTIVE) {
  return {
    _id: new mongoose.Types.ObjectId(),
    role,
    status,
  } as any;
}

test('realtime rooms include personal and role rooms only', () => {
  const rider = testUser(Role.RIDER);
  assert.deepStrictEqual(realtimeRoomNames(rider), [
    `user:${String(rider._id)}`,
    'riders',
  ]);

  const admin = testUser(Role.ADMIN);
  assert.deepStrictEqual(realtimeRoomNames(admin), [
    `user:${String(admin._id)}`,
    'admins',
  ]);

  const customer = testUser(Role.CUSTOMER);
  assert.deepStrictEqual(realtimeRoomNames(customer), [
    `user:${String(customer._id)}`,
  ]);
});

test('suspended users receive no role room', () => {
  const suspendedRider = testUser(Role.RIDER, AccountStatus.SUSPENDED);
  assert.deepStrictEqual(realtimeRoomNames(suspendedRider), [
    `user:${String(suspendedRider._id)}`,
  ]);
});
