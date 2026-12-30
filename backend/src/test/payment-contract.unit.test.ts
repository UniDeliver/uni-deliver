import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  OrderStatus,
  PAYMENT_ERROR_CODES,
  collectCodPaymentSchema,
  riderPaymentHistoryQuerySchema,
  validateCodCollection,
  validatePaymentCorrection,
} from '@unideliver/shared';

const RIDER_ID = '65f1a2b3c4d5e6f7a8b9c0a1';
const COLLECTION_ID = 'cod-65f1a2b3-9f2c-41d8-b4a1-0001';

test('collectCodPaymentSchema accepts integer cents + collectionId and rejects extra/invalid fields', () => {
  const parsed = collectCodPaymentSchema.parse({
    amountCollected: 95000,
    collectionId: ` ${COLLECTION_ID} `,
    note: ' Exact cash at Hostel C ',
  });
  assert.deepStrictEqual(parsed, {
    amountCollected: 95000,
    collectionId: COLLECTION_ID,
    note: 'Exact cash at Hostel C',
  });

  assert.ok(!collectCodPaymentSchema.safeParse({ amountCollected: -1, collectionId: COLLECTION_ID }).success);
  assert.ok(!collectCodPaymentSchema.safeParse({ amountCollected: 950.5, collectionId: COLLECTION_ID }).success);
  assert.ok(!collectCodPaymentSchema.safeParse({ amountCollected: 95000, collectionId: 'short' }).success);
  assert.ok(!collectCodPaymentSchema.safeParse({
    amountCollected: 95000,
    collectionId: COLLECTION_ID,
    collectedAt: '2026-12-01T00:00:00.000Z',
  }).success);
});

test('riderPaymentHistoryQuerySchema validates date ranges and pagination defaults', () => {
  assert.deepStrictEqual(riderPaymentHistoryQuerySchema.parse({}), { page: 1, limit: 20 });
  assert.deepStrictEqual(
    riderPaymentHistoryQuerySchema.parse({
      from: '2026-12-01',
      to: '2026-12-29',
      riderId: RIDER_ID,
      page: '2',
      limit: '50',
    }),
    { from: '2026-12-01', to: '2026-12-29', riderId: RIDER_ID, page: 2, limit: 50 },
  );

  assert.ok(!riderPaymentHistoryQuerySchema.safeParse({ from: '2026-12-01' }).success);
  assert.ok(!riderPaymentHistoryQuerySchema.safeParse({ from: '2026-12-29', to: '2026-12-01' }).success);
  assert.ok(!riderPaymentHistoryQuerySchema.safeParse({ from: '2026-01-01', to: '2026-06-01' }).success);
  assert.ok(!riderPaymentHistoryQuerySchema.safeParse({ riderId: 'not-an-id' }).success);
});

test('validateCodCollection allows exact frozen amount on out_for_delivery/delivered and replays idempotently', () => {
  const fresh = validateCodCollection({
    orderStatus: OrderStatus.OUT_FOR_DELIVERY,
    expected: 95000,
    existingCollection: null,
    input: { amountCollected: 95000, collectionId: COLLECTION_ID },
  });
  assert.deepStrictEqual(fresh, { ok: true, idempotentReplay: false });

  const onDelivered = validateCodCollection({
    orderStatus: OrderStatus.DELIVERED,
    expected: 95000,
    existingCollection: null,
    input: { amountCollected: 95000, collectionId: COLLECTION_ID },
  });
  assert.deepStrictEqual(onDelivered, { ok: true, idempotentReplay: false });

  const replay = validateCodCollection({
    orderStatus: OrderStatus.DELIVERED,
    expected: 95000,
    existingCollection: { collectionId: COLLECTION_ID, amountCollected: 95000 },
    input: { amountCollected: 95000, collectionId: COLLECTION_ID },
  });
  assert.deepStrictEqual(replay, { ok: true, idempotentReplay: true });
});

test('validateCodCollection rejects duplicate collection, amount tampering, and ineligible statuses', () => {
  const duplicate = validateCodCollection({
    orderStatus: OrderStatus.OUT_FOR_DELIVERY,
    expected: 95000,
    existingCollection: { collectionId: COLLECTION_ID, amountCollected: 95000 },
    input: { amountCollected: 95000, collectionId: 'cod-different-key-9999' },
  });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.equal(duplicate.code, PAYMENT_ERROR_CODES.PAYMENT_ALREADY_COLLECTED);
    assert.equal(duplicate.httpStatus, 409);
  }

  const tampered = validateCodCollection({
    orderStatus: OrderStatus.OUT_FOR_DELIVERY,
    expected: 95000,
    existingCollection: null,
    input: { amountCollected: 90000, collectionId: COLLECTION_ID },
  });
  assert.equal(tampered.ok, false);
  if (!tampered.ok) {
    assert.equal(tampered.code, PAYMENT_ERROR_CODES.PAYMENT_AMOUNT_MISMATCH);
    assert.equal(tampered.httpStatus, 422);
    assert.deepStrictEqual(tampered.details, { expected: 95000, amountCollected: 90000 });
  }

  for (const status of [OrderStatus.PENDING, OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.PICKED_UP, OrderStatus.CANCELLED]) {
    const ineligible = validateCodCollection({
      orderStatus: status,
      expected: 95000,
      existingCollection: null,
      input: { amountCollected: 95000, collectionId: COLLECTION_ID },
    });
    assert.equal(ineligible.ok, false);
    if (!ineligible.ok) {
      assert.equal(ineligible.code, PAYMENT_ERROR_CODES.ORDER_NOT_ELIGIBLE_FOR_COD);
      assert.equal(ineligible.httpStatus, 409);
    }
  }
});

test('validatePaymentCorrection handles append-only adjust and reverse transitions', () => {
  const adjust = validatePaymentCorrection({
    expected: 90000,
    collected: 85000,
    corrections: [],
    input: {
      type: 'adjust',
      amount: 5000,
      reason: 'Rider miskeyed 850.00 instead of 900.00; confirmed cash.',
      expectedNetCollected: 85000,
    },
  });
  assert.deepStrictEqual(adjust, {
    ok: true,
    delta: 5000,
    previousNetCollected: 85000,
    nextNetCollected: 90000,
    previousState: 'mismatch',
    nextState: 'corrected',
  });

  const reverse = validatePaymentCorrection({
    expected: 90000,
    collected: 90000,
    corrections: [],
    input: {
      type: 'reverse',
      reason: 'Rider recorded COD on the wrong order before handover.',
      expectedNetCollected: 90000,
    },
  });
  assert.deepStrictEqual(reverse, {
    ok: true,
    delta: -90000,
    previousNetCollected: 90000,
    nextNetCollected: 0,
    previousState: 'ok',
    nextState: 'unpaid',
  });
});

test('validatePaymentCorrection rejects uncollected, stale, double-reversed, and negative-net corrections', () => {
  const uncollected = validatePaymentCorrection({
    expected: 90000,
    collected: null,
    corrections: [],
    input: {
      type: 'adjust',
      amount: 90000,
      reason: 'Attempting to correct an order without a collection.',
      expectedNetCollected: 0,
    },
  });
  assert.equal(uncollected.ok, false);
  if (!uncollected.ok) {
    assert.equal(uncollected.code, PAYMENT_ERROR_CODES.PAYMENT_NOT_COLLECTED);
    assert.equal(uncollected.httpStatus, 409);
  }

  const stale = validatePaymentCorrection({
    expected: 90000,
    collected: 85000,
    corrections: [{ amount: 5000 }],
    input: {
      type: 'adjust',
      amount: 5000,
      reason: 'Second admin with stale net amount on screen.',
      expectedNetCollected: 85000,
    },
  });
  assert.equal(stale.ok, false);
  if (!stale.ok) {
    assert.equal(stale.code, PAYMENT_ERROR_CODES.PAYMENT_STALE);
    assert.equal(stale.httpStatus, 409);
  }

  const doubleReverse = validatePaymentCorrection({
    expected: 90000,
    collected: 90000,
    corrections: [{ amount: -90000 }],
    input: {
      type: 'reverse',
      reason: 'Attempting to reverse an already reversed payment.',
      expectedNetCollected: 0,
    },
  });
  assert.equal(doubleReverse.ok, false);
  if (!doubleReverse.ok) {
    assert.equal(doubleReverse.code, PAYMENT_ERROR_CODES.PAYMENT_ALREADY_REVERSED);
    assert.equal(doubleReverse.httpStatus, 409);
  }

  const negativeNet = validatePaymentCorrection({
    expected: 90000,
    collected: 50000,
    corrections: [],
    input: {
      type: 'adjust',
      amount: -60000,
      reason: 'Adjustment exceeding current net collected amount.',
      expectedNetCollected: 50000,
    },
  });
  assert.equal(negativeNet.ok, false);
  if (!negativeNet.ok) {
    assert.equal(negativeNet.code, PAYMENT_ERROR_CODES.INVALID_CORRECTION_AMOUNT);
    assert.equal(negativeNet.httpStatus, 422);
  }
});
