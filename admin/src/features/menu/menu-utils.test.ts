import assert from 'node:assert/strict';
import test from 'node:test';
import { formatLkrCents, lkrInputValue, parseLkrCents } from './menu-utils';

test('parses positive LKR values into integer cents without accepting fractional cents', () => {
  assert.equal(parseLkrCents('1250'), 125000);
  assert.equal(parseLkrCents('12.5'), 1250);
  assert.equal(parseLkrCents('0.01'), 1);
  assert.equal(parseLkrCents('0'), null);
  assert.equal(parseLkrCents('-2.50'), null);
  assert.equal(parseLkrCents('12.345'), null);
  assert.equal(parseLkrCents('1e3'), null);
  assert.equal(parseLkrCents('90071992547409.92'), null);
});

test('formats integer cents for the form and LKR display', () => {
  assert.equal(lkrInputValue(125000), '1250.00');
  assert.equal(formatLkrCents(125000), 'LKR 1,250.00');
});
