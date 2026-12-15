import assert from 'node:assert/strict';
import {
  OrderStatus,
  PaymentMethod,
  Role,
  canTransitionOrderStatus,
  createOrderSchema,
  cancelOrderSchema,
} from '@unideliver/shared';

console.log('Running UTH-1 Order Contract Unit Tests...\n');

// 1. Valid checkout payload passes validation
const validOrder = createOrderSchema.safeParse({
  restaurantId: '65f1a2b3c4d5e6f7a8b9c0d1',
  items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 2 }],
  deliveryAddress: {
    label: 'Hostel C',
    zoneName: 'Pambahinna Campus',
    addressLine1: 'New Girls Hostel, Room 12',
    instructions: 'Call when at the gate',
  },
  paymentMethod: PaymentMethod.COD,
  idempotencyKey: 'order-req-12345678',
});
assert.equal(validOrder.success, true, 'Valid order payload should pass');
console.log('✓ 1. Valid checkout payload passed');

// 2. Float quantity or missing idempotency key fails validation
const invalidOrder = createOrderSchema.safeParse({
  restaurantId: '65f1a2b3c4d5e6f7a8b9c0d1',
  items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 1.5 }],
  deliveryAddress: {
    label: 'Hostel C',
    zoneName: 'Pambahinna Campus',
    addressLine1: 'Room 12',
  },
  idempotencyKey: 'short',
});
assert.equal(invalidOrder.success, false, 'Float quantity & short idempotencyKey must fail');
console.log('✓ 2. Invalid quantity & short idempotencyKey rejected');

// 3. Customer can cancel ONLY while order is PENDING
assert.equal(
  canTransitionOrderStatus(OrderStatus.PENDING, OrderStatus.CANCELLED, Role.CUSTOMER),
  true,
  'Customer should be able to cancel a PENDING order',
);
console.log('✓ 3. Customer cancellation in PENDING allowed');

// 4. Customer CANNOT cancel once order is ACCEPTED or PREPARING
assert.equal(
  canTransitionOrderStatus(OrderStatus.ACCEPTED, OrderStatus.CANCELLED, Role.CUSTOMER),
  false,
  'Customer must NOT cancel an ACCEPTED order',
);
assert.equal(
  canTransitionOrderStatus(OrderStatus.PREPARING, OrderStatus.CANCELLED, Role.CUSTOMER),
  false,
  'Customer must NOT cancel a PREPARING order',
);
console.log('✓ 4. Customer cancellation after ACCEPTED/PREPARING blocked');

// 5. Rider lifecycle transitions work properly
assert.equal(
  canTransitionOrderStatus(OrderStatus.PENDING, OrderStatus.ACCEPTED, Role.RIDER),
  true,
  'Rider can accept a PENDING order',
);
assert.equal(
  canTransitionOrderStatus(OrderStatus.OUT_FOR_DELIVERY, OrderStatus.DELIVERED, Role.RIDER),
  true,
  'Rider can mark OUT_FOR_DELIVERY order as DELIVERED',
);
assert.equal(
  canTransitionOrderStatus(OrderStatus.PENDING, OrderStatus.DELIVERED, Role.RIDER),
  false,
  'Rider cannot skip directly from PENDING to DELIVERED',
);
console.log('✓ 5. Rider lifecycle transition rules verified');

// 6. Cancel reason validation
assert.equal(cancelOrderSchema.safeParse({ reason: 'No' }).success, false);
assert.equal(cancelOrderSchema.safeParse({ reason: 'Ordered by mistake' }).success, true);
console.log('✓ 6. Cancellation reason validation verified');

console.log('\n✅ All UTH-1 Order Contract tests passed!');