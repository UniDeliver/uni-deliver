import assert from 'node:assert/strict';
import test from 'node:test';
import { AdminOrderRefreshTargets, refreshAdminOrderQueries } from '../hooks/useAdminOrderRealtime';

function createTargets(orderId?: string): { targets: AdminOrderRefreshTargets; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    targets: {
      orderId,
      reloadOrders: () => calls.push('orders'),
      reloadOrder: () => calls.push('order'),
      reloadRiders: () => calls.push('riders'),
      reloadSummary: () => calls.push('summary'),
      reloadPayments: () => calls.push('payments'),
    },
  };
}

test('order events refetch order lists and rider data without applying payload state', () => {
  const { targets, calls } = createTargets('order-1');

  refreshAdminOrderQueries({ type: 'order:updated', orderId: 'other-order' }, targets);
  assert.deepEqual(calls, ['orders', 'riders', 'summary', 'payments']);

  calls.length = 0;
  refreshAdminOrderQueries({ type: 'order:taken', orderId: 'order-1' }, targets);
  assert.deepEqual(calls, ['orders', 'riders', 'summary', 'payments', 'order']);
});

test('only reconnects refresh all current queries', () => {
  const { targets, calls } = createTargets('order-1');

  refreshAdminOrderQueries({ type: 'connected', reconnected: false }, targets);
  assert.deepEqual(calls, []);

  refreshAdminOrderQueries({ type: 'connected', reconnected: true }, targets);
  assert.deepEqual(calls, ['orders', 'order', 'riders', 'summary', 'payments']);

  refreshAdminOrderQueries({ type: 'disconnected' }, targets);
  assert.deepEqual(calls, ['orders', 'order', 'riders', 'summary', 'payments']);
});
