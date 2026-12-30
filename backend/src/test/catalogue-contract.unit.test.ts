import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createMenuItemSchema,
  updateMenuItemSchema,
} from '@unideliver/shared';

const validItem = {
  name: 'Iced Tea',
  category: 'Drinks',
};

test('menu item prices are positive safe integer cents on create and update', () => {
  for (const price of [1, 25000, Number.MAX_SAFE_INTEGER]) {
    assert.ok(createMenuItemSchema.safeParse({ ...validItem, price }).success);
    assert.ok(updateMenuItemSchema.safeParse({ price }).success);
  }

  for (const price of [0, -1, 1.5, '25000', null, 'invalid', Number.MAX_SAFE_INTEGER + 1]) {
    assert.ok(!createMenuItemSchema.safeParse({ ...validItem, price }).success);
    assert.ok(!updateMenuItemSchema.safeParse({ price }).success);
  }
});

test('menu item updates reject fields outside the allowed schema', () => {
  assert.ok(!updateMenuItemSchema.safeParse({
    price: 25000,
    restaurantId: '65f1a2b3c4d5e6f7a8b9c0d1',
  }).success);
});
