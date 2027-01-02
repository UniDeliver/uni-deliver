import assert from 'assert';
import {
  OrderStatus,
  PaymentStatus,
  ReportOrderRecord,
  computeDailyBreakdown,
  computeLiveSnapshot,
  computePlacedByHour,
  computeReportSummary,
  formatLkr,
  localRangeUtc,
  reportRangeQuerySchema,
  stuckLevel,
  toLocalDate,
} from '@unideliver/shared';

/** Local Asia/Colombo time → Date. */
const lk = (s: string) => new Date(`${s}:00+05:30`);

function history(...entries: [OrderStatus, string][]) {
  return entries.map(([status, at]) => ({ status, at: lk(at) }));
}

// Worked example: docs/admin/SHA-1-report-metrics.md §5 (rider share 100%).
const workedExample: ReportOrderRecord[] = [
  {
    id: 'UD-A',
    status: OrderStatus.DELIVERED,
    placedAt: lk('2026-12-07T12:10'),
    deliveredAt: lk('2026-12-07T12:48'),
    riderId: 'r1',
    riderName: 'Kasun',
    pricing: { itemsSubtotal: 120000, deliveryFee: 15000, total: 135000 },
    payment: { status: PaymentStatus.COLLECTED, amountCollected: 135000, collectedAt: lk('2026-12-07T12:47') },
    statusHistory: history(
      [OrderStatus.PENDING, '2026-12-07T12:10'],
      [OrderStatus.ACCEPTED, '2026-12-07T12:14'],
      [OrderStatus.DELIVERED, '2026-12-07T12:48'],
    ),
  },
  {
    id: 'UD-B',
    status: OrderStatus.DELIVERED,
    placedAt: lk('2026-12-07T13:05'),
    deliveredAt: lk('2026-12-07T13:40'),
    riderId: 'r2',
    riderName: 'Nimal',
    pricing: { itemsSubtotal: 80000, deliveryFee: 10000, total: 90000 },
    payment: { status: PaymentStatus.COLLECTED, amountCollected: 90000, collectedAt: lk('2026-12-07T13:39') },
    statusHistory: history(
      [OrderStatus.PENDING, '2026-12-07T13:05'],
      [OrderStatus.ACCEPTED, '2026-12-07T13:07'],
      [OrderStatus.DELIVERED, '2026-12-07T13:40'],
    ),
  },
  {
    id: 'UD-C',
    status: OrderStatus.CANCELLED,
    placedAt: lk('2026-12-07T13:20'),
    pricing: { itemsSubtotal: 50000, deliveryFee: 10000, total: 60000 },
    payment: { status: PaymentStatus.UNPAID },
    cancellation: { byRole: 'customer', at: lk('2026-12-07T13:22') },
  },
  {
    id: 'UD-D',
    status: OrderStatus.OUT_FOR_DELIVERY,
    placedAt: lk('2026-12-07T19:00'),
    riderId: 'r1',
    pricing: { itemsSubtotal: 60000, deliveryFee: 15000, total: 75000 },
    payment: { status: PaymentStatus.UNPAID },
  },
  {
    id: 'UD-E',
    status: OrderStatus.DELIVERED,
    placedAt: lk('2026-12-06T23:50'),
    deliveredAt: lk('2026-12-07T00:25'),
    riderId: 'r1',
    riderName: 'Kasun',
    pricing: { itemsSubtotal: 40000, deliveryFee: 10000, total: 50000 },
    payment: { status: PaymentStatus.COLLECTED, amountCollected: 50000, collectedAt: lk('2026-12-07T00:24') },
    statusHistory: history(
      [OrderStatus.PENDING, '2026-12-06T23:50'],
      [OrderStatus.ACCEPTED, '2026-12-06T23:52'],
      [OrderStatus.DELIVERED, '2026-12-07T00:25'],
    ),
  },
];

function test(name: string, fn: () => void) {
  fn();
  console.log(`  ✅ ${name}`);
}

console.log('🧪 Report metrics (SHA-2)\n');

test('day boundaries are Asia/Colombo calendar days', () => {
  const { start, end } = localRangeUtc('2026-12-07', '2026-12-07');
  assert.strictEqual(start.toISOString(), '2026-12-06T18:30:00.000Z');
  assert.strictEqual(end.toISOString(), '2026-12-07T18:30:00.000Z');
  assert.strictEqual(toLocalDate(new Date('2026-12-06T18:29:59.999Z')), '2026-12-06');
  assert.strictEqual(toLocalDate(new Date('2026-12-06T18:30:00.000Z')), '2026-12-07');
});

const day = computeReportSummary(workedExample, '2026-12-07', '2026-12-07');

test('worked example 2026-12-07: volume', () => {
  assert.strictEqual(day.volume.placed, 4);
  assert.strictEqual(day.volume.delivered, 3);
  assert.strictEqual(day.volume.cancelled, 1);
  assert.deepStrictEqual(day.volume.cancelledByRole, { customer: 1, admin: 0 });
  assert.strictEqual(day.volume.cancellationRate, 0.25);
});

test('orders by hour use Colombo hours and only orders placed in range', () => {
  const nonZero = (hours: number[]) => hours.flatMap((n, h) => (n ? [[h, n]] : []));
  const hours = computePlacedByHour(workedExample, '2026-12-07', '2026-12-07');
  assert.strictEqual(hours.length, 24);
  assert.deepStrictEqual(nonZero(hours), [[12, 1], [13, 2], [19, 1]]);
  assert.strictEqual(hours.reduce((a, b) => a + b, 0), day.volume.placed);
  // 23:50 belongs to the day before, and a two-day range adds both days up.
  assert.deepStrictEqual(nonZero(computePlacedByHour(workedExample, '2026-12-06', '2026-12-06')), [[23, 1]]);
  assert.strictEqual(computePlacedByHour(workedExample, '2026-12-06', '2026-12-07').reduce((a, b) => a + b, 0), 5);
  // The first and last minute of a local day.
  const at = (s: string) => ({ ...workedExample[0], placedAt: lk(s) });
  assert.deepStrictEqual(nonZero(computePlacedByHour([at('2026-12-07T00:00'), at('2026-12-07T23:59'), at('2026-12-08T00:00')], '2026-12-07', '2026-12-07')), [[0, 1], [23, 1]]);
});

test('worked example 2026-12-07: money (food cash is not revenue)', () => {
  assert.strictEqual(day.money.grossFoodValue, 240000);
  assert.strictEqual(day.money.deliveryFees, 35000);
  assert.strictEqual(day.money.riderShare, 35000);
  assert.strictEqual(day.money.platformFeeIncome, 0);
  assert.strictEqual(day.money.codCollected, 275000);
  assert.strictEqual(day.money.codOutstanding, 0);
  assert.strictEqual(day.money.averageOrderValue, 91667);
  assert.strictEqual(formatLkr(day.money.averageOrderValue!), 'LKR 916.67');
  assert.strictEqual(formatLkr(day.money.grossFoodValue), 'LKR 2,400.00');
});

test('worked example 2026-12-07: reconciliation OK', () => {
  assert.strictEqual(day.reconciliation.ok, true);
  assert.strictEqual(day.reconciliation.expected, 275000);
  assert.strictEqual(day.reconciliation.collectedNet, 275000);
  assert.strictEqual(day.reconciliation.difference, 0);
});

test('worked example 2026-12-07: median delivery is 35, not the mean 36', () => {
  assert.strictEqual(day.performance.deliveryMinutes.median, 35);
  assert.strictEqual(day.performance.onTimeRate, 1);
  assert.strictEqual(day.performance.timeToAcceptMinutes.median, 2);
});

test('worked example 2026-12-07: riders', () => {
  assert.deepStrictEqual(
    day.riders.map(r => [r.riderName, r.delivered, r.riderShare]),
    [['Kasun', 2, 25000], ['Nimal', 1, 10000]],
  );
});

test('worked example 2026-12-06: midnight boundary', () => {
  const prev = computeReportSummary(workedExample, '2026-12-06', '2026-12-06');
  assert.strictEqual(prev.volume.placed, 1);
  assert.strictEqual(prev.volume.delivered, 0);
  assert.strictEqual(prev.money.grossFoodValue, 0);
  assert.strictEqual(prev.money.deliveryFees, 0);
  assert.strictEqual(prev.money.codCollected, 0);
  assert.strictEqual(prev.money.averageOrderValue, null);
  assert.strictEqual(prev.performance.deliveryMinutes.median, null);
});

test('correction case: UD-B recorded 85000 then corrected +5000 nets to 275000', () => {
  const corrected = workedExample.map(o =>
    o.id === 'UD-B' ? { ...o, payment: { ...o.payment, amountCollected: 85000, correctionsNet: 5000 } } : o,
  );
  const s = computeReportSummary(corrected, '2026-12-07', '2026-12-07');
  assert.strictEqual(s.money.codCollected, 275000);
  assert.strictEqual(s.reconciliation.ok, true);
});

test('uncorrected short collection is reported as a mismatch', () => {
  const short = workedExample.map(o =>
    o.id === 'UD-B' ? { ...o, payment: { ...o.payment, amountCollected: 85000 } } : o,
  );
  const s = computeReportSummary(short, '2026-12-07', '2026-12-07');
  assert.strictEqual(s.reconciliation.ok, false);
  assert.strictEqual(s.reconciliation.difference, -5000);
  assert.deepStrictEqual(s.reconciliation.mismatchOrderIds, ['UD-B']);
});

test('empty period returns zeros and nulls, never NaN', () => {
  const s = computeReportSummary([], '2026-12-01', '2026-12-07');
  assert.strictEqual(s.volume.placed, 0);
  assert.strictEqual(s.volume.cancellationRate, null);
  assert.strictEqual(s.money.averageOrderValue, null);
  assert.strictEqual(s.performance.onTimeRate, null);
  assert.ok(!JSON.stringify(s).includes('NaN'));
});

test('reassignments count on the local day they happened', () => {
  const reassignedAt = [lk('2026-12-06T23:59'), lk('2026-12-07T00:00'), lk('2026-12-07T19:10')];
  const daily = computeDailyBreakdown(workedExample, '2026-12-06', '2026-12-07', { reassignedAt });
  assert.deepStrictEqual(daily.map(d => d.performance.reassignments), [2, 1]);
  assert.strictEqual(computeReportSummary(workedExample, '2026-12-07', '2026-12-07').performance.reassignments, 0);
});

test('daily breakdown is newest first and adds up', () => {
  const daily = computeDailyBreakdown(workedExample, '2026-12-06', '2026-12-07');
  assert.deepStrictEqual(daily.map(d => d.from), ['2026-12-07', '2026-12-06']);
  assert.strictEqual(daily.reduce((s, d) => s + d.volume.placed, 0), 5);
});

test('live snapshot', () => {
  const live = computeLiveSnapshot(workedExample, lk('2026-12-07T19:30'));
  assert.deepStrictEqual(live, { inProgress: 1, waitingForRider: 0, oldestWaitingMinutes: null });
});

test('range query validation', () => {
  assert.ok(reportRangeQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-07' }).success);
  assert.ok(!reportRangeQuerySchema.safeParse({ from: '2026-12-08', to: '2026-12-07' }).success);
  assert.ok(!reportRangeQuerySchema.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success);
  assert.ok(!reportRangeQuerySchema.safeParse({ from: '2026-01-01', to: '2026-12-31' }).success);
});

test('stuck-order levels', () => {
  assert.strictEqual(stuckLevel(OrderStatus.PENDING, 6, false), 'warn');
  assert.strictEqual(stuckLevel(OrderStatus.PENDING, 11, false), 'alert');
  assert.strictEqual(stuckLevel(OrderStatus.OUT_FOR_DELIVERY, 22, true), 'warn');
  assert.strictEqual(stuckLevel(OrderStatus.DELIVERED, 500, true), 'ok');
});

console.log('\n🎉 ALL REPORT METRIC TESTS PASSED');
