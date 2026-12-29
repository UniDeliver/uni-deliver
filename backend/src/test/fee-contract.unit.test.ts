import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FEE_ERROR_CODES,
  FeeSettingsConfig,
  calculateDeliveryFeeQuote,
  calculateRiderEarning,
  deliveryZoneOptionSchema,
  feeCalculationInputSchema,
  feeCalculationResultSchema,
} from '@unideliver/shared';

const ACTIVE_ZONE_ID = '65f1a2b3c4d5e6f7a8b9c0e1';
const INACTIVE_ZONE_ID = '65f1a2b3c4d5e6f7a8b9c0e2';
const UNKNOWN_ZONE_ID = '65f1a2b3c4d5e6f7a8b9c0ff';
const RESTAURANT_ID = '65f1a2b3c4d5e6f7a8b9c0d1';

const baseSettings: FeeSettingsConfig = {
  deliveryZones: [
    { id: ACTIVE_ZONE_ID, name: 'Hostel Block C', fee: 10000, isActive: true },
    { id: INACTIVE_ZONE_ID, name: 'Old Staff Quarters', fee: 15000, isActive: false },
  ],
  isAcceptingOrders: true,
  minOrderAmount: 50000,
  riderEarningPercentOfFee: 100,
};

test('feeCalculationInputSchema accepts valid ObjectId zone and integer cents subtotal', () => {
  const parsed = feeCalculationInputSchema.parse({
    zoneId: ACTIVE_ZONE_ID,
    itemsSubtotal: 85000,
    restaurantId: RESTAURANT_ID,
  });
  assert.deepStrictEqual(parsed, {
    zoneId: ACTIVE_ZONE_ID,
    itemsSubtotal: 85000,
    restaurantId: RESTAURANT_ID,
  });
  assert.ok(feeCalculationInputSchema.safeParse({ zoneId: ACTIVE_ZONE_ID, itemsSubtotal: 0 }).success);
});

test('feeCalculationInputSchema rejects non-ObjectId zones, negative/fractional amounts, and client-supplied fees', () => {
  assert.ok(!feeCalculationInputSchema.safeParse({ zoneId: 'campus', itemsSubtotal: 85000 }).success);
  assert.ok(!feeCalculationInputSchema.safeParse({ zoneId: ACTIVE_ZONE_ID, itemsSubtotal: -100 }).success);
  assert.ok(!feeCalculationInputSchema.safeParse({ zoneId: ACTIVE_ZONE_ID, itemsSubtotal: 850.5 }).success);
  assert.ok(!feeCalculationInputSchema.safeParse({
    zoneId: ACTIVE_ZONE_ID,
    itemsSubtotal: 85000,
    deliveryFee: 0,
  }).success);
});

test('calculateRiderEarning uses deliveryFee only and rounds half-up to integer cents', () => {
  assert.equal(calculateRiderEarning(10000, 100), 10000);
  assert.equal(calculateRiderEarning(12500, 85), 10625);
  assert.equal(calculateRiderEarning(10001, 33), 3300);
  assert.equal(calculateRiderEarning(10000, 0), 0);
  assert.equal(calculateRiderEarning(0, 100), 0);

  assert.throws(() => calculateRiderEarning(-1, 100), RangeError);
  assert.throws(() => calculateRiderEarning(100.5, 100), RangeError);
  assert.throws(() => calculateRiderEarning(10000, 101), RangeError);
  assert.throws(() => calculateRiderEarning(10000, -5), RangeError);
});

test('calculateDeliveryFeeQuote computes valid quote and keeps food cash separate from rider earnings', () => {
  const outcome = calculateDeliveryFeeQuote(
    { zoneId: ACTIVE_ZONE_ID, itemsSubtotal: 85000, restaurantId: RESTAURANT_ID },
    { ...baseSettings, riderEarningPercentOfFee: 85 },
  );

  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;

  assert.deepStrictEqual(outcome.data, {
    zoneId: ACTIVE_ZONE_ID,
    zoneName: 'Hostel Block C',
    deliveryFee: 10000,
    itemsSubtotal: 85000,
    total: 95000,
    riderEarning: 8500,
    riderEarningPercentOfFee: 85,
    currency: 'LKR',
  });
  assert.ok(feeCalculationResultSchema.safeParse(outcome.data).success);
  assert.ok(deliveryZoneOptionSchema.safeParse({
    id: outcome.data.zoneId,
    name: outcome.data.zoneName,
    fee: outcome.data.deliveryFee,
  }).success);
});

test('calculateDeliveryFeeQuote rejects unknown and inactive delivery zones', () => {
  const unknown = calculateDeliveryFeeQuote(
    { zoneId: UNKNOWN_ZONE_ID, itemsSubtotal: 85000 },
    baseSettings,
  );
  assert.equal(unknown.ok, false);
  if (!unknown.ok) {
    assert.equal(unknown.code, FEE_ERROR_CODES.UNSUPPORTED_DELIVERY_ZONE);
    assert.equal(unknown.httpStatus, 422);
  }

  const inactive = calculateDeliveryFeeQuote(
    { zoneId: INACTIVE_ZONE_ID, itemsSubtotal: 85000 },
    baseSettings,
  );
  assert.equal(inactive.ok, false);
  if (!inactive.ok) {
    assert.equal(inactive.code, FEE_ERROR_CODES.UNSUPPORTED_DELIVERY_ZONE);
    assert.equal(inactive.httpStatus, 422);
  }
});

test('calculateDeliveryFeeQuote enforces service availability and minimum order amount boundaries', () => {
  const closed = calculateDeliveryFeeQuote(
    { zoneId: ACTIVE_ZONE_ID, itemsSubtotal: 85000 },
    { ...baseSettings, isAcceptingOrders: false },
  );
  assert.equal(closed.ok, false);
  if (!closed.ok) {
    assert.equal(closed.code, FEE_ERROR_CODES.SERVICE_CLOSED);
    assert.equal(closed.httpStatus, 409);
  }

  const belowMin = calculateDeliveryFeeQuote(
    { zoneId: ACTIVE_ZONE_ID, itemsSubtotal: 49999 },
    baseSettings,
  );
  assert.equal(belowMin.ok, false);
  if (!belowMin.ok) {
    assert.equal(belowMin.code, FEE_ERROR_CODES.BELOW_MIN_ORDER_AMOUNT);
    assert.equal(belowMin.httpStatus, 422);
    assert.deepStrictEqual(belowMin.details, {
      itemsSubtotal: 49999,
      minOrderAmount: 50000,
    });
  }

  const exactMin = calculateDeliveryFeeQuote(
    { zoneId: ACTIVE_ZONE_ID, itemsSubtotal: 50000 },
    baseSettings,
  );
  assert.equal(exactMin.ok, true);
});

test('calculateDeliveryFeeQuote rejects invalid fee or percentage configuration', () => {
  const badFee = calculateDeliveryFeeQuote(
    { zoneId: ACTIVE_ZONE_ID, itemsSubtotal: 85000 },
    {
      ...baseSettings,
      deliveryZones: [{ id: ACTIVE_ZONE_ID, name: 'Hostel Block C', fee: -500, isActive: true }],
    },
  );
  assert.equal(badFee.ok, false);
  if (!badFee.ok) {
    assert.equal(badFee.code, FEE_ERROR_CODES.INVALID_FEE_CONFIGURATION);
    assert.equal(badFee.httpStatus, 500);
  }

  const badPercent = calculateDeliveryFeeQuote(
    { zoneId: ACTIVE_ZONE_ID, itemsSubtotal: 85000 },
    { ...baseSettings, riderEarningPercentOfFee: 120 },
  );
  assert.equal(badPercent.ok, false);
  if (!badPercent.ok) {
    assert.equal(badPercent.code, FEE_ERROR_CODES.INVALID_FEE_CONFIGURATION);
    assert.equal(badPercent.httpStatus, 500);
  }
});
