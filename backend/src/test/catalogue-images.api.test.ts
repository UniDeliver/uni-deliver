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
  await harness.start('catalogue_images');
});

beforeEach(async () => {
  await harness.clear();
  admin = await harness.user(Role.ADMIN, 'Catalogue Admin');
  customer = await harness.user(Role.CUSTOMER, 'Catalogue Customer');
});

after(async () => {
  await harness.stop();
});

const restaurantImage = {
  imageUrl: 'https://res.cloudinary.com/unideliver-test/image/upload/v1/uni-delivery/restaurants/restaurant-one.jpg',
  imagePublicId: 'uni-delivery/restaurants/restaurant-one',
};

const menuItemImage = {
  imageUrl: 'https://res.cloudinary.com/unideliver-test/image/upload/v1/uni-delivery/menu-items/item-one.jpg',
  imagePublicId: 'uni-delivery/menu-items/item-one',
};

test('restaurant and menu CRUD saves, updates, preserves and removes Cloudinary images', async () => {
  const createdRestaurant = await harness.call(admin, 'POST', '/admin/restaurants', {
    name: 'Campus Kitchen',
    phone: '0112345678',
    address: 'Campus',
    area: 'Colombo',
    categories: ['Drinks'],
    ...restaurantImage,
  });
  assert.equal(createdRestaurant.status, 201);

  const restaurantId = createdRestaurant.body.data._id as string;
  const savedRestaurant = await RestaurantModel.findById(restaurantId).lean();
  assert.equal(savedRestaurant?.imageUrl, restaurantImage.imageUrl);
  assert.equal(savedRestaurant?.imagePublicId, restaurantImage.imagePublicId);

  const restaurantUpdate = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}`,
    { name: 'Campus Kitchen Updated' }
  );
  assert.equal(restaurantUpdate.status, 200);
  assert.equal(restaurantUpdate.body.data.imageUrl, restaurantImage.imageUrl);
  assert.equal(restaurantUpdate.body.data.imagePublicId, restaurantImage.imagePublicId);

  const newRestaurantImage = {
    imageUrl: 'https://res.cloudinary.com/unideliver-test/image/upload/v1/uni-delivery/restaurants/restaurant-two.jpg',
    imagePublicId: 'uni-delivery/restaurants/restaurant-two',
  };
  const replacedRestaurant = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}`,
    newRestaurantImage
  );
  assert.equal(replacedRestaurant.status, 200);
  assert.equal(replacedRestaurant.body.data.imageUrl, newRestaurantImage.imageUrl);
  assert.equal(replacedRestaurant.body.data.imagePublicId, newRestaurantImage.imagePublicId);
  const restaurantAudit = await AuditLogModel.findOne({
    entity: 'restaurant',
    entityId: restaurantId,
    action: 'restaurant.update',
  }).sort({ at: -1 }).lean();
  assert.equal(restaurantAudit?.before?.imagePublicId, restaurantImage.imagePublicId);
  assert.equal(restaurantAudit?.after?.imagePublicId, newRestaurantImage.imagePublicId);

  const removedRestaurantImage = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}`,
    { imageUrl: null }
  );
  assert.equal(removedRestaurantImage.status, 200);
  const restaurantWithoutImage = await RestaurantModel.findById(restaurantId).lean();
  assert.equal(restaurantWithoutImage?.imageUrl, undefined);
  assert.equal(restaurantWithoutImage?.imagePublicId, undefined);

  const createdItem = await harness.call(
    admin,
    'POST',
    `/admin/restaurants/${restaurantId}/menu-items`,
    {
      name: 'Iced Tea',
      category: 'Drinks',
      price: 25000,
      ...menuItemImage,
    }
  );
  assert.equal(createdItem.status, 201);

  const itemId = createdItem.body.data._id as string;
  const savedItem = await MenuItemModel.findById(itemId).lean();
  assert.equal(savedItem?.imageUrl, menuItemImage.imageUrl);
  assert.equal(savedItem?.imagePublicId, menuItemImage.imagePublicId);

  const itemWithoutImageChange = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/menu-items/${itemId}`,
    { name: 'Iced Tea Updated' }
  );
  assert.equal(itemWithoutImageChange.status, 200);
  assert.equal(itemWithoutImageChange.body.data.imageUrl, menuItemImage.imageUrl);
  assert.equal(itemWithoutImageChange.body.data.imagePublicId, menuItemImage.imagePublicId);

  const newMenuItemImage = {
    imageUrl: 'https://res.cloudinary.com/unideliver-test/image/upload/v1/uni-delivery/menu-items/item-two.jpg',
    imagePublicId: 'uni-delivery/menu-items/item-two',
  };
  const replacedItem = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/menu-items/${itemId}`,
    newMenuItemImage
  );
  assert.equal(replacedItem.status, 200);
  assert.equal(replacedItem.body.data.imageUrl, newMenuItemImage.imageUrl);
  assert.equal(replacedItem.body.data.imagePublicId, newMenuItemImage.imagePublicId);
  const menuItemAudit = await AuditLogModel.findOne({
    entity: 'menu_item',
    entityId: itemId,
    action: 'menu_item.update',
  }).sort({ at: -1 }).lean();
  assert.equal(menuItemAudit?.before?.imagePublicId, menuItemImage.imagePublicId);
  assert.equal(menuItemAudit?.after?.imagePublicId, newMenuItemImage.imagePublicId);
  const persistedItem = await MenuItemModel.findById(itemId).lean();
  assert.equal(persistedItem?.imageUrl, newMenuItemImage.imageUrl);
  assert.equal(persistedItem?.imagePublicId, newMenuItemImage.imagePublicId);

  const removedItemImage = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}/menu-items/${itemId}`,
    { imageUrl: null }
  );
  assert.equal(removedItemImage.status, 200);
  const itemWithoutImage = await MenuItemModel.findById(itemId).lean();
  assert.equal(itemWithoutImage?.imageUrl, undefined);
  assert.equal(itemWithoutImage?.imagePublicId, undefined);
});

test('catalogue images remain optional and image mutations require a valid admin and Cloudinary metadata', async () => {
  const restaurant = await harness.call(admin, 'POST', '/admin/restaurants', {
    name: 'No Image Restaurant',
    phone: '0112345678',
    address: 'Campus',
    area: 'Colombo',
    categories: ['Meals'],
  });
  assert.equal(restaurant.status, 201);
  const restaurantId = restaurant.body.data._id as string;

  const noImageItem = await harness.call(
    admin,
    'POST',
    `/admin/restaurants/${restaurantId}/menu-items`,
    { name: 'Rice', category: 'Meals', price: 40000 }
  );
  assert.equal(noImageItem.status, 201);
  assert.equal(noImageItem.body.data.imageUrl, undefined);

  const invalidImage = await harness.call(admin, 'PATCH', `/admin/restaurants/${restaurantId}`, {
    imageUrl: 'https://example.com/not-cloudinary.jpg',
  });
  assert.equal(invalidImage.status, 422);

  const mismatchedPublicId = await harness.call(
    admin,
    'PATCH',
    `/admin/restaurants/${restaurantId}`,
    {
      imageUrl: restaurantImage.imageUrl,
      imagePublicId: 'uni-delivery/menu-items/item-one',
    }
  );
  assert.equal(mismatchedPublicId.status, 422);

  assert.equal(
    (await harness.call(customer, 'PATCH', `/admin/restaurants/${restaurantId}`, restaurantImage)).status,
    403
  );
  assert.equal(
    (await harness.call(null, 'PATCH', `/admin/restaurants/${restaurantId}`, restaurantImage)).status,
    401
  );
});
