import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { Role } from '@unideliver/shared';
import { ApiHarness } from './api-harness';
import { AuditLogModel } from '../models/audit-log.model';
import { MenuItemModel } from '../models/menu-item.model';
import { RestaurantModel } from '../models/restaurant.model';

const harness = new ApiHarness();
let admin: Awaited<ReturnType<ApiHarness['user']>>;
let customer: Awaited<ReturnType<ApiHarness['user']>>;

before(async () => {
  await harness.start('catalogue_api');
});

beforeEach(async () => {
  await harness.clear();
  admin = await harness.user(Role.ADMIN, 'Catalogue Admin');
  customer = await harness.user(Role.CUSTOMER, 'Catalogue Customer');
});

after(async () => {
  await harness.stop();
});

const createRestaurant = async () => harness.call(admin, 'POST', '/admin/restaurants', {
  name: 'Campus Kitchen',
  phone: '0112345678',
  address: 'Campus',
  area: 'Colombo',
  categories: ['Meals'],
});

const createMenuItem = async (restaurantId: string) => harness.call(
  admin,
  'POST',
  `/admin/restaurants/${restaurantId}/menu-items`,
  { name: 'Rice and Curry', category: 'Meals', price: 25000 },
);

test('catalogue API supports public reads and complete admin catalogue lifecycle', async () => {
  const createdRestaurant = await createRestaurant();
  assert.equal(createdRestaurant.status, 201);
  const restaurantId = createdRestaurant.body.data._id as string;

  assert.equal((await harness.call(null, 'GET', '/restaurants')).status, 200);
  assert.equal((await harness.call(customer, 'GET', `/restaurants/${restaurantId}`)).status, 200);
  assert.equal((await harness.call(null, 'GET', `/restaurants/${restaurantId}/menu`)).body.data.length, 0);
  assert.equal((await harness.call(admin, 'GET', '/admin/restaurants')).status, 200);
  assert.equal((await harness.call(admin, 'GET', `/admin/restaurants/${restaurantId}`)).status, 200);

  const restaurantUpdate = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}`,
    { name: 'Campus Kitchen Updated' },
  );
  assert.equal(restaurantUpdate.status, 200);
  assert.equal(restaurantUpdate.body.data.name, 'Campus Kitchen Updated');

  const openedRestaurant = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/availability`,
    { isOpen: true },
  );
  assert.equal(openedRestaurant.status, 200);
  assert.equal(openedRestaurant.body.data.isOpen, true);

  const addedCategory = await harness.call(
    admin,
    'POST',
    `/admin/restaurants/${restaurantId}/categories`,
    { name: 'Sides' },
  );
  assert.equal(addedCategory.status, 201);
  assert.deepEqual((await harness.call(admin, 'GET', `/admin/restaurants/${restaurantId}/categories`)).body.data, [
    'Meals',
    'Sides',
  ]);

  const createdItem = await createMenuItem(restaurantId);
  assert.equal(createdItem.status, 201);
  const itemId = createdItem.body.data._id as string;

  const publicMenu = await harness.call(null, 'GET', `/restaurants/${restaurantId}/menu`);
  assert.equal(publicMenu.status, 200);
  assert.equal(publicMenu.body.data[0].category, 'Meals');
  assert.equal(publicMenu.body.data[0].items[0]._id, itemId);

  const allItems = await harness.call(admin, 'GET', `/admin/restaurants/${restaurantId}/menu-items`);
  assert.equal(allItems.status, 200);
  assert.equal(allItems.body.data.length, 1);
  assert.equal((await harness.call(admin, 'GET', `/admin/restaurants/${restaurantId}/menu-items/${itemId}`)).status, 200);

  const itemUpdate = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/menu-items/${itemId}`,
    { description: 'A freshly prepared meal' },
  );
  assert.equal(itemUpdate.status, 200);
  assert.equal(itemUpdate.body.data.description, 'A freshly prepared meal');
  assert.equal(itemUpdate.body.data.price, 25000);

  const unavailableItem = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/menu-items/${itemId}/availability`,
    { isAvailable: false },
  );
  assert.equal(unavailableItem.status, 200);
  assert.equal(unavailableItem.body.data.isAvailable, false);
  assert.equal((await harness.call(null, 'GET', `/restaurants/${restaurantId}/menu`)).body.data.length, 0);
  assert.equal((await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/menu-items/${itemId}/availability`,
    { isAvailable: true },
  )).status, 200);

  assert.equal((await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/categories/Meals`,
    { name: 'Main' },
  )).status, 409);
  assert.equal((await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/categories/Sides`,
    { name: 'Extras' },
  )).status, 200);
  assert.equal((await harness.call(
    admin,
    'DELETE',
    `/admin/restaurants/${restaurantId}/categories/Extras`,
  )).status, 200);

  const deactivatedItem = await harness.call(
    admin,
    'DELETE',
    `/admin/restaurants/${restaurantId}/menu-items/${itemId}`,
  );
  assert.equal(deactivatedItem.status, 200);
  assert.equal(deactivatedItem.body.data.isAvailable, false);
  assert.equal((await harness.call(admin, 'DELETE', `/admin/restaurants/${restaurantId}/categories/Meals`)).status, 409);

  const deactivatedRestaurant = await harness.call(
    admin,
    'DELETE',
    `/admin/restaurants/${restaurantId}`,
  );
  assert.equal(deactivatedRestaurant.status, 200);
  assert.equal(deactivatedRestaurant.body.data.isActive, false);
  assert.equal((await harness.call(null, 'GET', `/restaurants/${restaurantId}`)).status, 404);

  const actions = await AuditLogModel.find({
    entityId: { $in: [restaurantId, itemId] },
  }).distinct('action');
  for (const action of [
    'restaurant.create',
    'restaurant.update',
    'restaurant.availability.update',
    'restaurant.deactivate',
    'menu_item.create',
    'menu_item.update',
    'menu_item.availability.update',
    'menu_item.deactivate',
    'category.create',
    'category.update',
    'category.delete',
  ]) {
    assert.ok(actions.includes(action), `expected audit action ${action}`);
  }
});

test('price update validates input, persists cents, preserves other fields, and audits before/after', async () => {
  const restaurant = await createRestaurant();
  const restaurantId = restaurant.body.data._id as string;
  const created = await createMenuItem(restaurantId);
  const itemId = created.body.data._id as string;
  const endpoint = `/admin/restaurants/${restaurantId}/menu-items/${itemId}`;

  const changed = await harness.call(admin, 'PATCH', endpoint, { price: 37500 });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.data.price, 37500);

  const persisted = await MenuItemModel.findById(itemId).lean();
  assert.equal(persisted?.price, 37500);
  assert.equal(persisted?.name, 'Rice and Curry');
  assert.equal(persisted?.category, 'Meals');
  assert.equal(persisted?.isAvailable, true);

  const priceAudit = await AuditLogModel.findOne({
    entity: 'menu_item',
    entityId: itemId,
    action: 'menu_item.price.update',
  }).lean();
  assert.equal(priceAudit?.before?.price, 25000);
  assert.equal(priceAudit?.after?.price, 37500);
  assert.equal(JSON.stringify(priceAudit).match(/password|token|secret/i), null);

  for (const price of [0, -1, 1.5, '37500', null, 'invalid', Number.MAX_SAFE_INTEGER + 1]) {
    const response = await harness.call(admin, 'PATCH', endpoint, { price });
    assert.equal(response.status, 422, `price ${String(price)} should be rejected`);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
    assert.equal(JSON.stringify(response.body).match(/password|token|secret/i), null);
    assert.equal((await MenuItemModel.findById(itemId).lean())?.price, 37500);
  }

  const extraField = await harness.call(admin, 'PATCH', endpoint, {
    price: 40000,
    restaurantId: '65f1a2b3c4d5e6f7a8b9c0d1',
  });
  assert.equal(extraField.status, 422);
  assert.equal((await MenuItemModel.findById(itemId).lean())?.price, 37500);
});

test('catalogue mutation authorization and invalid IDs are enforced', async () => {
  const restaurant = await createRestaurant();
  const restaurantId = restaurant.body.data._id as string;
  const item = await createMenuItem(restaurantId);
  const itemId = item.body.data._id as string;

  const mutations: Array<[string, string, unknown?]> = [
    ['POST', '/admin/restaurants', {}],
    ['PATCH', `/admin/restaurants/${restaurantId}`, { name: 'Changed' }],
    ['PATCH', `/admin/restaurants/${restaurantId}/availability`, { isOpen: true }],
    ['DELETE', `/admin/restaurants/${restaurantId}`],
    ['POST', `/admin/restaurants/${restaurantId}/menu-items`, {}],
    ['PATCH', `/admin/restaurants/${restaurantId}/menu-items/${itemId}`, { price: 30000 }],
    ['PATCH', `/admin/restaurants/${restaurantId}/menu-items/${itemId}/availability`, { isAvailable: false }],
    ['DELETE', `/admin/restaurants/${restaurantId}/menu-items/${itemId}`],
    ['POST', `/admin/restaurants/${restaurantId}/categories`, { name: 'Drinks' }],
    ['PATCH', `/admin/restaurants/${restaurantId}/categories/Meals`, { name: 'Main' }],
    ['DELETE', `/admin/restaurants/${restaurantId}/categories/Meals`],
  ];

  for (const [method, path, body] of mutations) {
    assert.equal((await harness.call(null, method, path, body)).status, 401, `${method} ${path} must require authentication`);
    assert.equal((await harness.call(customer, method, path, body)).status, 403, `${method} ${path} must require admin`);
  }

  const invalidId = await harness.call(admin, 'PATCH', '/admin/restaurants/not-an-id', { name: 'Invalid' });
  assert.equal(invalidId.status, 422);
  assert.equal(invalidId.body.error.code, 'VALIDATION_ERROR');

  const invalidItemId = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/menu-items/not-an-id`,
    { price: 30000 },
  );
  assert.equal(invalidItemId.status, 422);
  assert.equal(invalidItemId.body.error.code, 'VALIDATION_ERROR');
});

test('image upload endpoint is restricted to admins and reports a missing file', async () => {
  assert.equal((await harness.call(null, 'POST', '/admin/uploads/image')).status, 401);
  assert.equal((await harness.call(customer, 'POST', '/admin/uploads/image')).status, 403);
  const noFile = await harness.call(admin, 'POST', '/admin/uploads/image');
  assert.equal(noFile.status, 400);
});

test('catalogue persistence and audit snapshots contain no credential fields', async () => {
  const restaurant = await createRestaurant();
  const item = await createMenuItem(restaurant.body.data._id as string);
  const restaurantRecord = await RestaurantModel.findById(restaurant.body.data._id).lean();
  const itemRecord = await MenuItemModel.findById(item.body.data._id).lean();
  assert.equal(restaurantRecord?.name, 'Campus Kitchen');
  assert.equal(itemRecord?.price, 25000);

  const logs = await AuditLogModel.find().lean();
  assert.ok(logs.length >= 2);
  for (const log of logs) {
    assert.equal(JSON.stringify(log).match(/password|token|secret/i), null);
  }
});
