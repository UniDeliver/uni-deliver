import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  OrderStatus,
  Role,
  acceptRiderOrderSchema,
  adminAssignOrderSchema,
  adminRiderListQuerySchema,
  canTransitionOrderStatus,
  cancelOrderSchema,
  createOrderSchema,
  customerOrderListQuerySchema,
  orderDeliveryAddressSchema,
  orderItemInputSchema,
  updateOrderStatusSchema,
  rejectRiderOrderSchema,
} from '@unideliver/shared';

const menuItemId = '65f1a2b3c4d5e6f7a8b9c0d2';
const validInput = {
  items: [{ menuItemId, quantity: 2 }],
};

test('create order contract accepts server-priced item ids and bounded integer quantities', () => {
  assert.deepStrictEqual(createOrderSchema.parse(validInput), validInput);
  assert.ok(createOrderSchema.safeParse({
    items: [{ menuItemId, quantity: 50 }],
  }).success);
  assert.ok(!createOrderSchema.safeParse({
    items: [{ menuItemId, quantity: 0 }],
  }).success);
  assert.ok(!createOrderSchema.safeParse({
    items: [{ menuItemId, quantity: 1.5 }],
  }).success);
  assert.ok(!createOrderSchema.safeParse({
    items: [{ menuItemId, quantity: 51 }],
  }).success);
});

test('create order contract rejects client pricing, legacy checkout fields, and duplicate items', () => {
  assert.ok(!createOrderSchema.safeParse({
    items: [{ menuItemId, quantity: 1, unitPrice: 1 }],
  }).success);
  assert.ok(!createOrderSchema.safeParse({
    ...validInput,
    restaurantId: '65f1a2b3c4d5e6f7a8b9c0d1',
    deliveryAddress: {
      label: 'Hostel C',
      zoneName: 'Pambahinna Campus',
      addressLine1: 'Room 12',
    },
    paymentMethod: 'cod',
    idempotencyKey: 'order-req-12345678',
  }).success);
  assert.ok(!createOrderSchema.safeParse({
    items: [
      { menuItemId, quantity: 1 },
      { menuItemId, quantity: 2 },
    ],
  }).success);
});

test('shared item and delivery-address schemas validate their respective shapes', () => {
  assert.ok(orderItemInputSchema.safeParse({ menuItemId, quantity: 3 }).success);
  assert.ok(!orderItemInputSchema.safeParse({ menuItemId, quantity: 3, subtotal: 1 }).success);

  assert.ok(orderDeliveryAddressSchema.safeParse({
    label: 'Hostel C',
    zoneName: 'Pambahinna Campus',
    addressLine1: 'New Girls Hostel, Room 12',
    instructions: 'Call when at the gate',
  }).success);
  assert.ok(!orderDeliveryAddressSchema.safeParse({
    label: ' ',
    zoneName: 'Pambahinna Campus',
    addressLine1: 'Room 12',
  }).success);
});

test('cancellation keeps an optional reason with the shared length constraints', () => {
  assert.deepStrictEqual(cancelOrderSchema.parse(undefined), {});
  assert.ok(!cancelOrderSchema.safeParse({ reason: 'No' }).success);
  assert.ok(!cancelOrderSchema.safeParse({ reason: '   ' }).success);
  assert.deepStrictEqual(
    cancelOrderSchema.parse({ reason: ' Ordered by mistake ' }),
    { reason: 'Ordered by mistake' },
  );
  assert.ok(!cancelOrderSchema.safeParse({ reason: 'x'.repeat(241) }).success);
});

test('order-history query applies pagination defaults and limits', () => {
  assert.deepStrictEqual(customerOrderListQuerySchema.parse({}), { page: 1, limit: 20 });
  assert.deepStrictEqual(
    customerOrderListQuerySchema.parse({ status: OrderStatus.PENDING, limit: 100 }),
    { status: OrderStatus.PENDING, page: 1, limit: 100 },
  );
  assert.ok(!customerOrderListQuerySchema.safeParse({ page: 0 }).success);
  assert.ok(!customerOrderListQuerySchema.safeParse({ limit: 101 }).success);
});

test('status transitions enforce customer cancellation and rider lifecycle rules', () => {
  assert.ok(canTransitionOrderStatus(
    OrderStatus.PENDING,
    OrderStatus.CANCELLED,
    Role.CUSTOMER,
  ));
  assert.ok(!canTransitionOrderStatus(
    OrderStatus.ACCEPTED,
    OrderStatus.CANCELLED,
    Role.CUSTOMER,
  ));
  assert.ok(!canTransitionOrderStatus(
    OrderStatus.PREPARING,
    OrderStatus.CANCELLED,
    Role.CUSTOMER,
  ));
  assert.ok(canTransitionOrderStatus(
    OrderStatus.PENDING,
    OrderStatus.ACCEPTED,
    Role.RIDER,
  ));
  assert.ok(canTransitionOrderStatus(
    OrderStatus.OUT_FOR_DELIVERY,
    OrderStatus.DELIVERED,
    Role.RIDER,
  ));
  assert.ok(!canTransitionOrderStatus(
    OrderStatus.PENDING,
    OrderStatus.DELIVERED,
    Role.RIDER,
  ));
});

test('status-update schema validates lifecycle status and optional note', () => {
  assert.deepStrictEqual(
    updateOrderStatusSchema.parse({
      status: OrderStatus.PREPARING,
      expectedStatus: OrderStatus.ACCEPTED,
      note: 'Preparation started',
    }),
    {
      status: OrderStatus.PREPARING,
      expectedStatus: OrderStatus.ACCEPTED,
      note: 'Preparation started',
    },
  );
  assert.ok(!updateOrderStatusSchema.safeParse({ status: 'unknown' }).success);
  assert.ok(!updateOrderStatusSchema.safeParse({ status: OrderStatus.PREPARING }).success);
});

test('admin rider query accepts only explicit boolean query values', () => {
  assert.deepStrictEqual(adminRiderListQuerySchema.parse({ available: 'true' }), { available: true });
  assert.deepStrictEqual(adminRiderListQuerySchema.parse({ available: 'false' }), { available: false });
  assert.deepStrictEqual(adminRiderListQuerySchema.parse({}), {});
  assert.ok(!adminRiderListQuerySchema.safeParse({ available: 'yes' }).success);
  assert.ok(!adminRiderListQuerySchema.safeParse({ zone: 'north' }).success);
});

test('admin assignment contract distinguishes first assignment from stale-safe reassignment', () => {
  const riderId = '65f1a2b3c4d5e6f7a8b9c0d2';
  const expectedRiderId = '65f1a2b3c4d5e6f7a8b9c0d3';
  assert.deepStrictEqual(
    adminAssignOrderSchema.parse({ riderId, expectedStatus: OrderStatus.PENDING }),
    { riderId, expectedStatus: OrderStatus.PENDING },
  );
  assert.deepStrictEqual(
    adminAssignOrderSchema.parse({
      riderId,
      expectedStatus: OrderStatus.ACCEPTED,
      expectedRiderId,
      reason: 'Original rider unavailable',
    }),
    {
      riderId,
      expectedStatus: OrderStatus.ACCEPTED,
      expectedRiderId,
      reason: 'Original rider unavailable',
    },
  );
  assert.ok(!adminAssignOrderSchema.safeParse({
    riderId,
    expectedStatus: OrderStatus.PREPARING,
    reason: 'No expected rider',
  }).success);
  assert.ok(!adminAssignOrderSchema.safeParse({
    riderId,
    expectedStatus: OrderStatus.ACCEPTED,
    expectedRiderId,
    reason: 'No',
  }).success);
  assert.ok(!adminAssignOrderSchema.safeParse({
    riderId,
    expectedStatus: OrderStatus.ACCEPTED,
    expectedRiderId,
    reason: 'x'.repeat(241),
  }).success);
  assert.ok(!adminAssignOrderSchema.safeParse({
    riderId,
    expectedStatus: OrderStatus.PICKED_UP,
    expectedRiderId,
    reason: 'Not allowed after pickup',
  }).success);
});

test('rider acceptance only accepts an empty request body', () => {
  assert.deepStrictEqual(acceptRiderOrderSchema.parse({}), {});
  assert.ok(!acceptRiderOrderSchema.safeParse({ riderId: '65f1a2b3c4d5e6f7a8b9c0d2' }).success);
});

test('rider rejection only accepts an empty request body', () => {
  assert.deepStrictEqual(rejectRiderOrderSchema.parse({}), {});
  assert.ok(!rejectRiderOrderSchema.safeParse({ riderId: '65f1a2b3c4d5e6f7a8b9c0d2' }).success);
});
