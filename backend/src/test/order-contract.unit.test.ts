import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOrderSchema, cancelOrderSchema, customerOrderListQuerySchema } from '@unideliver/shared';

const validInput = {
  items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 2 }],
};

test('create order contract accepts item ids and bounded integer quantities', () => {
  assert.deepStrictEqual(createOrderSchema.parse(validInput), validInput);
  assert.ok(createOrderSchema.safeParse({
    items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 50 }],
  }).success);
  assert.ok(!createOrderSchema.safeParse({
    items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 0 }],
  }).success);
  assert.ok(!createOrderSchema.safeParse({
    items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 51 }],
  }).success);
});

test('create order contract rejects client-supplied prices and duplicate menu items', () => {
  assert.ok(!createOrderSchema.safeParse({
    items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 1, unitPrice: 1 }],
  }).success);
  assert.ok(!createOrderSchema.safeParse({
    items: [
      { menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 1 },
      { menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 2 },
    ],
  }).success);
});

test('cancel and order-list contracts apply defaults and limits', () => {
  assert.deepStrictEqual(cancelOrderSchema.parse(undefined), {});
  assert.deepStrictEqual(customerOrderListQuerySchema.parse({}), { page: 1, limit: 20 });
  assert.ok(!customerOrderListQuerySchema.safeParse({ page: 0 }).success);
});
