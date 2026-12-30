import test from 'node:test';
import assert from 'node:assert/strict';
import { Role } from '@unideliver/shared';
import { ApiHarness } from './api-harness';
import { RestaurantModel } from '../models/restaurant.model';
import { MenuItemModel } from '../models/menu-item.model';

const harness = new ApiHarness();

test.before(async () => {
  await harness.start('sar3');
});

test.after(async () => {
  await harness.stop();
});

test.beforeEach(async () => {
  await harness.clear();
});

test('SAR-3: customer can add, update, and delete own saved addresses with delivery instructions; other users cannot', async () => {
  const alice = await harness.user(Role.CUSTOMER, 'Alice Student');
  const bob = await harness.user(Role.CUSTOMER, 'Bob Student');

  // Add first address — automatically becomes default
  const created1 = await harness.call(alice, 'POST', '/users/me/addresses', {
    label: 'Hostel B',
    addressLine1: 'Hostel B, Room 204',
    landmark: 'Near main stairwell',
    instructions: 'Call on arrival at the ground gate',
  });
  assert.equal(created1.status, 201);
  assert.equal(created1.body.data.user.addresses.length, 1);
  const addr1Id = created1.body.data.user.addresses[0]._id as string;
  assert.equal(created1.body.data.user.addresses[0].isDefault, true);
  assert.equal(created1.body.data.user.addresses[0].instructions, 'Call on arrival at the ground gate');

  // Add second address as default — demotes first
  const created2 = await harness.call(alice, 'POST', '/users/me/addresses', {
    label: 'Main Library',
    addressLine1: 'Library Entrance Bench',
    isDefault: true,
  });
  assert.equal(created2.status, 201);
  assert.equal(created2.body.data.user.addresses.length, 2);
  assert.equal(created2.body.data.user.addresses[0].isDefault, false);
  assert.equal(created2.body.data.user.addresses[1].isDefault, true);

  // Bob cannot edit or delete Alice's address
  const bobPatch = await harness.call(bob, 'PATCH', `/users/me/addresses/${addr1Id}`, {
    label: 'Hacked',
  });
  assert.equal(bobPatch.status, 404);

  const bobDelete = await harness.call(bob, 'DELETE', `/users/me/addresses/${addr1Id}`);
  assert.equal(bobDelete.status, 404);

  // Alice updates her first address
  const updated = await harness.call(alice, 'PATCH', `/users/me/addresses/${addr1Id}`, {
    label: 'Hostel B Updated',
    instructions: 'Leave with security desk',
  });
  assert.equal(updated.status, 200);
  const updatedAddr = (updated.body.data.user.addresses as Array<{ _id: string; label: string; instructions?: string }>)
    .find(a => a._id === addr1Id);
  assert.equal(updatedAddr?.label, 'Hostel B Updated');
  assert.equal(updatedAddr?.instructions, 'Leave with security desk');

  // Alice deletes her second (default) address — first becomes default again
  const addr2Id = created2.body.data.user.addresses[1]._id as string;
  const deleted = await harness.call(alice, 'DELETE', `/users/me/addresses/${addr2Id}`);
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.data.user.addresses.length, 1);
  assert.equal(deleted.body.data.user.addresses[0].isDefault, true);
});

test('SAR-3: customer catalogue read endpoints list active outlets, filter by category, and return grouped available menu items', async () => {
  const activeOutlet = await RestaurantModel.create({
    name: 'Campus Kitchen',
    phone: '+94772002001',
    address: 'Main Campus Road',
    area: 'Belihuloya',
    categories: ['Meals', 'Drinks'],
    isActive: true,
    isOpen: true,
    sortOrder: 1,
  });

  await RestaurantModel.create({
    name: 'Closed Hidden Outlet',
    phone: '+94772002002',
    address: 'Side Lane',
    area: 'Belihuloya',
    categories: ['Snacks'],
    isActive: false,
    isOpen: false,
    sortOrder: 2,
  });

  await MenuItemModel.create([
    {
      restaurantId: activeOutlet._id,
      name: 'Chicken Rice Bowl',
      description: 'Grilled chicken with seasoned rice',
      category: 'Meals',
      price: 65000,
      isAvailable: true,
    },
    {
      restaurantId: activeOutlet._id,
      name: 'Iced Milo',
      category: 'Drinks',
      price: 25000,
      isAvailable: true,
    },
    {
      restaurantId: activeOutlet._id,
      name: 'Sold Out Burger',
      category: 'Meals',
      price: 75000,
      isAvailable: false,
    },
  ]);

  const listRes = await harness.call(null, 'GET', '/restaurants?category=Meals');
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.data.length, 1);
  assert.equal(listRes.body.data[0].name, 'Campus Kitchen');

  const menuRes = await harness.call(null, 'GET', `/restaurants/${String(activeOutlet._id)}/menu`);
  assert.equal(menuRes.status, 200);
  const groups = menuRes.body.data as Array<{ category: string; items: Array<{ name: string; price: number }> }>;
  const allItems = groups.flatMap(g => g.items);
  assert.equal(allItems.length, 2);
  assert.ok(allItems.some(i => i.name === 'Chicken Rice Bowl' && i.price === 65000));
  assert.ok(!allItems.some(i => i.name === 'Sold Out Burger'));
});
