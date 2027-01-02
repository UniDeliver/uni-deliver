import test from 'node:test';
import assert from 'node:assert/strict';
import { Role } from '@unideliver/shared';
import { ApiHarness } from './api-harness';
import { MenuItemModel } from '../models/menu-item.model';
import { RestaurantModel } from '../models/restaurant.model';
import { UserModel } from '../models/user.model';

const harness = new ApiHarness();

test.before(async () => {
  await harness.start('sar4');
});

test.after(async () => {
  await harness.stop();
});

test.beforeEach(async () => {
  await harness.clear();
});

test('SAR-4: live menu item + saved campus address handoff into COD checkout', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'SAR4 Customer');
  const otherCustomer = await harness.user(Role.CUSTOMER, 'SAR4 Other');

  // Other customer saves an address
  const otherAddrRes = await harness.call(otherCustomer, 'POST', '/users/me/addresses', {
    label: 'Other Hostel',
    addressLine1: 'Hostel Z Room 99',
    isDefault: true,
  });
  assert.equal(otherAddrRes.status, 201);
  const otherAddressId = (
    otherAddrRes.body.data.user.addresses[0].id
    ?? otherAddrRes.body.data.user.addresses[0]._id
  ) as string;
  assert.ok(otherAddressId);

  // 1. Customer saves a campus spot with hostel/room and delivery instructions
  const saveRes = await harness.call(customer, 'POST', '/users/me/addresses', {
    label: 'Hostel Block C',
    addressLine1: 'Block C, 2nd Floor, Room 214',
    landmark: 'Near Canteen Stairs',
    instructions: 'Call on arrival at the ground floor gate',
    isDefault: true,
  });
  assert.equal(saveRes.status, 201);
  const savedAddressId = (saveRes.body.data.user.addresses[0].id ?? saveRes.body.data.user.addresses[0]._id) as string;
  assert.ok(savedAddressId);

  // 2. Seed a live restaurant + menu item in MongoDB
  const restaurant = await RestaurantModel.create({
    name: 'SAR4 Campus Kitchen',
    phone: '+94770001234',
    address: 'Campus Center',
    area: 'Belihuloya',
    categories: ['Meals'],
    isActive: true,
    isOpen: true,
    sortOrder: 1,
  });
  const menuItem = await MenuItemModel.create({
    restaurantId: restaurant._id,
    name: 'Campus Kottu Special',
    description: 'Freshly prepared chicken kottu',
    category: 'Meals',
    price: 92000, // LKR 920.00
    isAvailable: true,
  });

  // 3. Place COD order with the live menuItemId and saved deliveryAddressId
  const orderRes = await harness.call(
    customer,
    'POST',
    '/orders',
    {
      items: [{ menuItemId: String(menuItem._id), quantity: 2 }],
      deliveryAddressId: savedAddressId,
    },
    { 'Idempotency-Key': 'sar4-live-handoff-001' },
  );
  assert.equal(orderRes.status, 201);
  const order = orderRes.body.data;
  assert.equal(order.restaurantName, 'SAR4 Campus Kitchen');
  assert.equal(order.pricing.itemsSubtotal, 184000);
  assert.equal(order.deliveryAddress.label, 'Hostel Block C');
  assert.equal(order.deliveryAddress.addressLine1, 'Block C, 2nd Floor, Room 214');
  assert.equal(order.deliveryAddress.landmark, 'Near Canteen Stairs');
  assert.equal(order.deliveryAddress.instructions, 'Call on arrival at the ground floor gate');

  // 4. Reject using another user's saved deliveryAddressId
  const crossUserRes = await harness.call(
    customer,
    'POST',
    '/orders',
    {
      items: [{ menuItemId: String(menuItem._id), quantity: 1 }],
      deliveryAddressId: otherAddressId,
    },
    { 'Idempotency-Key': 'sar4-cross-addr-001' },
  );
  assert.equal(crossUserRes.status, 422);
});

test('SAR-4: push token register/remove lifecycle and role/token boundaries', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'SAR4 Push User');
  const rider = await harness.user(Role.RIDER, 'SAR4 Rider');
  const expoToken = 'ExponentPushToken[sar4-test-device-token]';

  // Register push token
  const regRes = await harness.call(customer, 'POST', '/users/me/push-token', { token: expoToken });
  assert.equal(regRes.status, 200);
  const afterReg = await UserModel.findById(customer._id);
  assert.deepEqual(afterReg?.pushTokens, [expoToken]);

  // Remove push token (as called on sign-out)
  const delRes = await harness.call(customer, 'DELETE', '/users/me/push-token', { token: expoToken });
  assert.equal(delRes.status, 200);
  const afterDel = await UserModel.findById(customer._id);
  assert.deepEqual(afterDel?.pushTokens, []);

  // Invalid JWT rejected with 401
  const invalidRes = await harness.call(null, 'GET', '/auth/me', undefined, {
    Authorization: 'Bearer invalid.jwt.token',
  });
  assert.equal(invalidRes.status, 401);

  // Rider cannot place customer orders (403)
  const riderOrderRes = await harness.call(
    rider,
    'POST',
    '/orders',
    { items: [{ menuItemId: '65f1a2b3c4d5e6f7a8b9c0d2', quantity: 1 }] },
    { 'Idempotency-Key': 'sar4-rider-blocked-001' },
  );
  assert.equal(riderOrderRes.status, 403);
});
