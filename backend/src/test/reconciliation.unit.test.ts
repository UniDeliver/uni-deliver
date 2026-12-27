import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AdminPaymentRowDto,
  adminPaymentsQuerySchema,
  cashTotals,
  cashTotalsByRider,
  correctionAmountCents,
  createPaymentCorrectionSchema,
  netCollectedCents,
  parseLkrToCents,
  reconciliationState,
} from '@unideliver/shared';

const row = (over: Partial<AdminPaymentRowDto>): AdminPaymentRowDto => ({
  orderId: 'o1', orderNo: 'UD-1', riderId: 'r1', riderName: 'Kasun', deliveredAt: '2026-12-06T08:00:00.000Z',
  expected: 90000, collected: 90000, corrections: [], netCollected: 90000, state: 'ok', ...over,
});

test('net amount is the original collection plus corrections', () => {
  assert.equal(netCollectedCents(85000, [{ amount: 5000 }]), 90000);
  assert.equal(netCollectedCents(null, []), 0);
});

test('state separates ok, mismatch, unpaid and corrected', () => {
  assert.equal(reconciliationState(90000, 90000, []), 'ok');
  assert.equal(reconciliationState(90000, 85000, []), 'mismatch');
  assert.equal(reconciliationState(90000, null, []), 'unpaid');
  assert.equal(reconciliationState(90000, 85000, [{ amount: 5000 }]), 'corrected');
  assert.equal(reconciliationState(90000, 85000, [{ amount: 1000 }]), 'mismatch');
  assert.equal(reconciliationState(90000, 90000, [{ amount: -90000 }]), 'unpaid');
});

test('a reversal removes the whole net amount', () => {
  assert.equal(correctionAmountCents(86000, { type: 'reverse' }), -86000);
  assert.equal(correctionAmountCents(85000, { type: 'adjust', amount: 5000 }), 5000);
});

test('totals are kept per rider and overall', () => {
  const rows = [
    row({}),
    row({ orderId: 'o2', riderId: 'r2', riderName: 'Amal', netCollected: 85000 }),
    row({ orderId: 'o3', expected: 10000, netCollected: 10000 }),
  ];
  assert.deepEqual(cashTotals(rows), { deliveries: 3, expected: 190000, netCollected: 185000, difference: -5000 });
  assert.deepEqual(cashTotalsByRider(rows).map(r => [r.riderName, r.deliveries, r.difference]), [['Amal', 1, -5000], ['Kasun', 2, 0]]);
});

test('typed rupees become exact cents', () => {
  const cases: [string, number | null][] = [
    ['50', 5000], ['+50.00', 5000], ['-50.5', -5050], ['−0.29', -29], ['1,350.00', 135000], ['0', 0], ['-0', 0],
    ['', null], ['1.234', null], ['1,35', null], ['abc', null], ['1e3', null],
  ];
  for (const [text, cents] of cases) assert.equal(parseLkrToCents(text), cents, text);
});

test('correction input is validated', () => {
  const ok = (v: unknown) => createPaymentCorrectionSchema.safeParse(v).success;
  const base = { reason: 'Confirmed cash with rider', expectedNetCollected: 85000 };
  assert.equal(ok({ type: 'adjust', amount: 5000, ...base }), true);
  assert.equal(ok({ type: 'reverse', ...base }), true);
  assert.equal(ok({ type: 'adjust', amount: 0, ...base }), false);
  assert.equal(ok({ type: 'adjust', amount: 50.5, ...base }), false);
  assert.equal(ok({ type: 'adjust', ...base }), false);
  assert.equal(ok({ type: 'reverse', amount: 5000, ...base }), false);
  assert.equal(ok({ type: 'reverse', ...base, reason: '  short   ' }), false);
});

test('query checks the date range', () => {
  const ok = (v: unknown) => adminPaymentsQuerySchema.safeParse(v).success;
  assert.equal(ok({ from: '2026-12-06', to: '2026-12-07', state: 'mismatch' }), true);
  assert.equal(ok({ from: '2026-12-07', to: '2026-12-06' }), false);
  assert.equal(ok({ from: '2026-01-01', to: '2026-12-06' }), false);
  assert.equal(ok({ from: '2026-02-30', to: '2026-03-01' }), false);
});
