import assert from 'node:assert/strict';
import test from 'node:test';
import { alertFor } from './admin-alerts';

test('only events an admin should notice become alerts', () => {
  assert.deepEqual(alertFor({ type: 'payment:collected', orderId: 'o1', orderNo: 'UD-1' }), {
    orderId: 'o1',
    text: 'Cash collected for order UD-1',
  });
  assert.equal(alertFor({ type: 'order:cancelled', orderId: 'o1', orderNo: null })!.text, 'Cancelled: an order');
  assert.equal(alertFor({ type: 'order:updated', orderId: 'o1' }), null);
  assert.equal(alertFor({ type: 'connected', reconnected: true }), null);
});
