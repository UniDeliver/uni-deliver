import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OrderStatus, computeReportSummary } from '@unideliver/shared';
import { deliveredAtOf, toReportRecord } from '../modules/reports/order-record';

// A stored order in the UTH-2 OrderModel shape (no deliveredAt field).
function storedOrder(overrides: Record<string, unknown> = {}) {
  return {
    _id: '65f1a2b3c4d5e6f7a8b9c0d1',
    orderNo: 'UD-20261207-0001',
    status: OrderStatus.DELIVERED,
    placedAt: new Date('2026-12-07T06:00:00Z'), // 11:30 Colombo
    riderId: '65f1a2b3c4d5e6f7a8b9c0aa',
    pricing: { itemsSubtotal: 80000, deliveryFee: 10000, total: 90000 },
    payment: {
      method: 'cod',
      status: 'collected',
      expected: 90000,
      amountCollected: 90000,
      collectedAt: new Date('2026-12-07T06:35:00Z'),
    },
    cancellation: null,
    statusHistory: [
      { status: OrderStatus.PENDING, at: new Date('2026-12-07T06:00:00Z'), byRole: 'customer' },
      { status: OrderStatus.ACCEPTED, at: new Date('2026-12-07T06:03:00Z'), byRole: 'admin' },
      { status: OrderStatus.DELIVERED, at: new Date('2026-12-07T06:35:00Z'), byRole: 'rider' },
    ],
    ...overrides,
  };
}

test('deliveredAt comes from the latest delivered statusHistory entry', () => {
  const order = storedOrder();
  assert.deepEqual(deliveredAtOf(order), new Date('2026-12-07T06:35:00Z'));
  assert.equal(deliveredAtOf(storedOrder({ statusHistory: [] })), null);
});

test('an explicit deliveredAt field wins over statusHistory', () => {
  const order = storedOrder({ deliveredAt: new Date('2026-12-07T06:40:00Z') });
  assert.deepEqual(deliveredAtOf(order), new Date('2026-12-07T06:40:00Z'));
});

test('non-delivered orders have no deliveredAt', () => {
  const record = toReportRecord(storedOrder({ status: OrderStatus.OUT_FOR_DELIVERY }), new Map());
  assert.equal(record.deliveredAt, null);
});

test('a stored delivered order is counted by the report metrics', () => {
  const names = new Map([['65f1a2b3c4d5e6f7a8b9c0aa', 'Nimal']]);
  const record = toReportRecord(storedOrder(), names);
  assert.equal(record.riderName, 'Nimal');
  assert.equal(record.id, '65f1a2b3c4d5e6f7a8b9c0d1');

  const summary = computeReportSummary([record], '2026-12-07', '2026-12-07');
  assert.equal(summary.volume.placed, 1);
  assert.equal(summary.volume.delivered, 1);
  assert.equal(summary.money.grossFoodValue, 80000);
  assert.equal(summary.money.deliveryFees, 10000);
  assert.equal(summary.performance.deliveryMinutes.median, 35);
});
