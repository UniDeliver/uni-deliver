import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import { Role } from '@unideliver/shared';
import { SettingsModel } from '../models/settings.model';
import { ApiHarness } from './api-harness';

const harness = new ApiHarness();

before(async () => {
  await harness.start('fees_api');
});

after(async () => {
  await harness.stop();
});

beforeEach(async () => {
  await harness.clear();
});

async function seedSettings(overrides: Partial<{ isAcceptingOrders: boolean; minOrderAmount: number; riderEarningPercentOfFee: number }> = {}) {
  const activeZoneId = new mongoose.Types.ObjectId('65f1a2b3c4d5e6f7a8b9c0e1');
  const inactiveZoneId = new mongoose.Types.ObjectId('65f1a2b3c4d5e6f7a8b9c0e2');

  await SettingsModel.create({
    _id: 'global',
    deliveryZones: [
      { _id: activeZoneId, name: 'Hostel Block C', fee: 10000, isActive: true },
      { _id: inactiveZoneId, name: 'Old Quarters', fee: 15000, isActive: false },
    ],
    cancellationWindowMinutes: 5,
    serviceHours: { open: '08:00', close: '22:00', timezone: 'Asia/Colombo' },
    isAcceptingOrders: overrides.isAcceptingOrders ?? true,
    minOrderAmount: overrides.minOrderAmount ?? 50000,
    riderEarningPercentOfFee: overrides.riderEarningPercentOfFee ?? 85,
  });

  return { activeZoneId: String(activeZoneId), inactiveZoneId: String(inactiveZoneId) };
}

test('GET /fees/zones returns only active delivery zones and requires authentication', async () => {
  const { activeZoneId } = await seedSettings();
  const customer = await harness.user(Role.CUSTOMER, 'Nimal');

  const unauth = await harness.call(null, 'GET', '/fees/zones');
  assert.equal(unauth.status, 401);

  const res = await harness.call(customer, 'GET', '/fees/zones');
  assert.equal(res.status, 200);
  assert.deepStrictEqual(res.body.data, {
    zones: [{ id: activeZoneId, name: 'Hostel Block C', fee: 10000 }],
    isAcceptingOrders: true,
    minOrderAmount: 50000,
    currency: 'LKR',
  });
});

test('POST /fees/calculate computes server-side quote and separates rider earning from food cash', async () => {
  const { activeZoneId } = await seedSettings({ riderEarningPercentOfFee: 85 });
  const customer = await harness.user(Role.CUSTOMER, 'Nimal');
  const rider = await harness.user(Role.RIDER, 'Kamal');

  const forbidden = await harness.call(rider, 'POST', '/fees/calculate', {
    zoneId: activeZoneId,
    itemsSubtotal: 85000,
  });
  assert.equal(forbidden.status, 403);

  const res = await harness.call(customer, 'POST', '/fees/calculate', {
    zoneId: activeZoneId,
    itemsSubtotal: 85000,
  });
  assert.equal(res.status, 200);
  assert.deepStrictEqual(res.body.data, {
    zoneId: activeZoneId,
    zoneName: 'Hostel Block C',
    deliveryFee: 10000,
    itemsSubtotal: 85000,
    total: 95000,
    riderEarning: 8500,
    riderEarningPercentOfFee: 85,
    currency: 'LKR',
  });
});

test('POST /fees/calculate rejects unsupported/inactive zones, below-min orders, closed service, and tampered fees', async () => {
  const { activeZoneId, inactiveZoneId } = await seedSettings();
  const customer = await harness.user(Role.CUSTOMER, 'Nimal');

  const inactive = await harness.call(customer, 'POST', '/fees/calculate', {
    zoneId: inactiveZoneId,
    itemsSubtotal: 85000,
  });
  assert.equal(inactive.status, 422);
  assert.equal(inactive.body.error.code, 'UNSUPPORTED_DELIVERY_ZONE');

  const unknown = await harness.call(customer, 'POST', '/fees/calculate', {
    zoneId: '65f1a2b3c4d5e6f7a8b9c0ff',
    itemsSubtotal: 85000,
  });
  assert.equal(unknown.status, 422);
  assert.equal(unknown.body.error.code, 'UNSUPPORTED_DELIVERY_ZONE');

  const belowMin = await harness.call(customer, 'POST', '/fees/calculate', {
    zoneId: activeZoneId,
    itemsSubtotal: 20000,
  });
  assert.equal(belowMin.status, 422);
  assert.equal(belowMin.body.error.code, 'BELOW_MIN_ORDER_AMOUNT');

  const tampered = await harness.call(customer, 'POST', '/fees/calculate', {
    zoneId: activeZoneId,
    itemsSubtotal: 85000,
    deliveryFee: 0,
  });
  assert.equal(tampered.status, 422);
  assert.equal(tampered.body.error.code, 'VALIDATION_ERROR');

  await SettingsModel.updateOne({ _id: 'global' }, { $set: { isAcceptingOrders: false } });
  const closed = await harness.call(customer, 'POST', '/fees/calculate', {
    zoneId: activeZoneId,
    itemsSubtotal: 85000,
  });
  assert.equal(closed.status, 409);
  assert.equal(closed.body.error.code, 'SERVICE_CLOSED');
});
