import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertIsolatedTestDatabase } from './test-database';

test('test database guard accepts the shared CI test database and suffixed isolated databases', () => {
  assert.doesNotThrow(() => assertIsolatedTestDatabase('mongodb://127.0.0.1:27017/unideliver_test'));
  assert.doesNotThrow(() => assertIsolatedTestDatabase('mongodb://127.0.0.1:27017/unideliver_test_orders_123'));
});

test('test database guard rejects database names outside the test namespace', () => {
  assert.throws(
    () => assertIsolatedTestDatabase('mongodb://127.0.0.1:27017/unideliver_dev'),
    /unideliver_test/,
  );
  assert.throws(
    () => assertIsolatedTestDatabase('mongodb://127.0.0.1:27017/unideliver_test-production'),
    /unideliver_test/,
  );
});
