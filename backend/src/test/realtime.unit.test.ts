import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { AccountStatus, OrderStatus, Role } from '@unideliver/shared';
import { realtimeRoomNames } from '../realtime/socket.server';
import {
  emitOrderTaken,
  emitOrderUpdated,
  setRealtimeServer,
} from '../realtime/realtime.events';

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

test('assignment events emit only minimal payloads to authenticated rooms', () => {
  const events: { room: string; event: string; payload: unknown }[] = [];
  const fakeServer = {
    to(room: string) {
      return {
        emit(event: string, payload: unknown) {
          events.push({ room, event, payload });
        },
      };
    },
  };
  setRealtimeServer(fakeServer as any);

  emitOrderUpdated(
    { orderId: 'order-1', status: OrderStatus.ACCEPTED, riderId: 'rider-1' },
    ['rider-1'],
    'customer-1',
  );
  emitOrderTaken({ orderId: 'order-1' });

  assert.ok(events.some(entry => entry.room === 'admins' && entry.event === 'order:updated'));
  assert.ok(events.some(entry => entry.room === 'riders' && entry.event === 'order:taken'));
  assert.ok(events.some(entry => entry.room === 'user:rider-1' && entry.event === 'order:updated'));
  assert.ok(events.some(entry => entry.room === 'user:customer-1' && entry.event === 'order:updated'));
  assert.deepStrictEqual(
    events.find(entry => entry.event === 'order:updated')?.payload,
    { orderId: 'order-1', status: OrderStatus.ACCEPTED, riderId: 'rider-1' },
  );
  setRealtimeServer(null);
});

test('assignment events are skipped when realtime server is unavailable', () => {
  setRealtimeServer(null);
  assert.doesNotThrow(() => {
    emitOrderUpdated({
      orderId: 'order-2',
      status: OrderStatus.ACCEPTED,
      riderId: 'rider-2',
    });
    emitOrderTaken({ orderId: 'order-2' });
  });
});
