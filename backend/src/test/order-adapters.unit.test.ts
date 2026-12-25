import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  customerAddressAdapter,
  fixtureCatalogueAdapter,
  fixtureDeliveryFeeAdapter,
  FIXTURE_CATALOGUE_ITEMS,
} from '../modules/orders/order.adapters';
import { IUser } from '../models/user.model';

test('fixture catalogue returns known items and omits unavailable ids', async () => {
  const [known] = await fixtureCatalogueAdapter.getItems([
    FIXTURE_CATALOGUE_ITEMS[0].menuItemId,
    '65f1a2b3c4d5e6f7a8b9c0ff',
  ]);
  assert.strictEqual(known?.name, 'Chicken Rice Bowl');
  assert.strictEqual(known?.unitPrice, 85000);
  assert.strictEqual(known?.available, true);
  assert.strictEqual(
    (await fixtureCatalogueAdapter.getItems(['65f1a2b3c4d5e6f7a8b9c0ff'])).length,
    0,
  );
});

test('address adapter resolves only server-owned saved addresses or profile drop-off points', async () => {
  const profile = {
    addresses: [],
    dropOffPoint: 'applied-sciences',
  } satisfies Pick<IUser, 'addresses' | 'dropOffPoint'>;
  const address = await customerAddressAdapter.resolve(profile);
  assert.strictEqual(address?.label, 'Applied Sciences Complex');

  const invalidSelection = await customerAddressAdapter.resolve(profile, '65f1a2b3c4d5e6f7a8b9c0ff');
  assert.strictEqual(invalidSelection, null);
});

test('fixture delivery fee is returned in integer LKR cents', async () => {
  assert.strictEqual(
    await fixtureDeliveryFeeAdapter.calculate({
      restaurantId: FIXTURE_CATALOGUE_ITEMS[0].restaurantId,
      zoneId: 'campus',
    }),
    10000,
  );
});
