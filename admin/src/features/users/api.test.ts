import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AccountStatus, Role } from '@unideliver/shared';
import { AdminApiError } from '../../lib/api';
import { usersApi } from './api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('user list sends role and status filters and accepts backend total-only metadata', async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  globalThis.fetch = async input => {
    requestUrl = String(input);
    return jsonResponse({ data: [], meta: { total: 3 } });
  };

  try {
    const response = await usersApi.list(null, {
      role: Role.CUSTOMER,
      status: AccountStatus.ACTIVE,
    });

    assert.ok(requestUrl.endsWith('/admin/users?role=customer&status=active'));
    assert.deepEqual(response, { data: [], meta: { total: 3 } });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('customer list errors preserve backend status, code, and message', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => jsonResponse({
    error: {
      code: 'CUSTOMER_LIST_UNAVAILABLE',
      message: 'Customer list is temporarily unavailable.',
    },
  }, 503);

  try {
    await assert.rejects(
      usersApi.list(null, { role: Role.CUSTOMER }),
      error =>
        error instanceof AdminApiError
        && error.status === 503
        && error.code === 'CUSTOMER_LIST_UNAVAILABLE'
        && error.message === 'Customer list is temporarily unavailable.',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rider status errors preserve the active-deliveries code for UI handling', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => jsonResponse({
    error: {
      code: 'RIDER_HAS_ACTIVE_DELIVERIES',
      message: 'The rider must complete all active deliveries before they can be deactivated.',
    },
  }, 409);

  try {
    await assert.rejects(
      usersApi.updateStatus(null, 'rider-id', AccountStatus.SUSPENDED),
      error =>
        error instanceof AdminApiError
        && error.status === 409
        && error.code === 'RIDER_HAS_ACTIVE_DELIVERIES'
        && error.message === 'The rider must complete all active deliveries before they can be deactivated.',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
