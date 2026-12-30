import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ADMINS_ROOM,
  AccountStatus,
  OrderStatus,
  PUSH_NOTIFICATION_TYPES,
  PaymentStatus,
  RIDERS_ROOM,
  Role,
  authorizedRoomsForUser,
  orderCancelledEventSchema,
  orderNewEventSchema,
  orderTakenEventSchema,
  orderUpdatedEventSchema,
  paymentCollectedEventSchema,
  paymentCorrectedEventSchema,
  pushNotificationDataSchema,
  userRoom,
} from '@unideliver/shared';

const USER_ID = '65f1a2b3c4d5e6f7a8b9c0a1';
const ORDER_ID = '65f1a2b3c4d5e6f7a8b9c0f0';
const EVENT_ID = 'evt-65f1a2b3-9f2c-41d8-b4a1-0001';
const OCCURRED_AT = '2026-12-29T14:22:10.000Z';

test('authorizedRoomsForUser enforces role-based rooms and blocks suspended or invalid accounts', () => {
  assert.deepStrictEqual(
    authorizedRoomsForUser({ userId: USER_ID, role: Role.CUSTOMER, status: AccountStatus.ACTIVE }),
    [userRoom(USER_ID)],
  );
  assert.deepStrictEqual(
    authorizedRoomsForUser({ userId: USER_ID, role: Role.RIDER, status: AccountStatus.ACTIVE }),
    [userRoom(USER_ID), RIDERS_ROOM],
  );
  assert.deepStrictEqual(
    authorizedRoomsForUser({ userId: USER_ID, role: Role.ADMIN, status: AccountStatus.ACTIVE }),
    [userRoom(USER_ID), ADMINS_ROOM],
  );
  assert.deepStrictEqual(
    authorizedRoomsForUser({ userId: USER_ID, role: Role.RIDER, status: AccountStatus.SUSPENDED }),
    [],
  );
  assert.deepStrictEqual(
    authorizedRoomsForUser({ userId: 'bad-id', role: Role.ADMIN, status: AccountStatus.ACTIVE }),
    [],
  );
});

test('Socket.IO order event schemas accept minimal payloads and reject PII leakage', () => {
  assert.ok(orderNewEventSchema.safeParse({
    eventId: EVENT_ID,
    occurredAt: OCCURRED_AT,
    orderId: ORDER_ID,
    orderNo: 'UD-20261229-0042',
    restaurantName: 'Main Cafeteria',
    zoneName: 'Hostel Block C',
    deliveryFee: 10000,
    total: 95000,
  }).success);

  // Must reject unallowed customer PII fields
  assert.ok(!orderNewEventSchema.safeParse({
    eventId: EVENT_ID,
    occurredAt: OCCURRED_AT,
    orderId: ORDER_ID,
    orderNo: 'UD-20261229-0042',
    restaurantName: 'Main Cafeteria',
    zoneName: 'Hostel Block C',
    deliveryFee: 10000,
    total: 95000,
    customerPhone: '+94771234567',
  }).success);

  assert.ok(orderUpdatedEventSchema.safeParse({
    eventId: EVENT_ID,
    occurredAt: OCCURRED_AT,
    orderId: ORDER_ID,
    orderNo: 'UD-20261229-0042',
    status: OrderStatus.ACCEPTED,
    riderId: USER_ID,
  }).success);

  assert.ok(orderTakenEventSchema.safeParse({
    eventId: EVENT_ID,
    occurredAt: OCCURRED_AT,
    orderId: ORDER_ID,
    riderId: USER_ID,
  }).success);

  assert.ok(orderCancelledEventSchema.safeParse({
    eventId: EVENT_ID,
    occurredAt: OCCURRED_AT,
    orderId: ORDER_ID,
    cancelledByRole: Role.CUSTOMER,
  }).success);

  // Riders cannot cancel orders
  assert.ok(!orderCancelledEventSchema.safeParse({
    eventId: EVENT_ID,
    occurredAt: OCCURRED_AT,
    orderId: ORDER_ID,
    cancelledByRole: Role.RIDER,
  }).success);
});

test('Socket.IO payment and push notification schemas validate expected payloads strictly', () => {
  assert.ok(paymentCollectedEventSchema.safeParse({
    eventId: EVENT_ID,
    occurredAt: OCCURRED_AT,
    orderId: ORDER_ID,
    orderNo: 'UD-20261229-0042',
    amountCollected: 95000,
    netCollected: 95000,
    paymentStatus: PaymentStatus.COLLECTED,
  }).success);

  assert.ok(paymentCorrectedEventSchema.safeParse({
    eventId: EVENT_ID,
    occurredAt: OCCURRED_AT,
    orderId: ORDER_ID,
    orderNo: 'UD-20261229-0042',
    netCollected: 90000,
    reconciliationState: 'corrected',
  }).success);

  assert.ok(pushNotificationDataSchema.safeParse({
    type: PUSH_NOTIFICATION_TYPES.ORDER_OUT_FOR_DELIVERY,
    eventId: EVENT_ID,
    orderId: ORDER_ID,
    orderNo: 'UD-20261229-0042',
  }).success);

  assert.ok(!pushNotificationDataSchema.safeParse({
    type: PUSH_NOTIFICATION_TYPES.ORDER_NEW,
    eventId: EVENT_ID,
    orderId: ORDER_ID,
    customerAddress: 'Room 12',
  }).success);
});
