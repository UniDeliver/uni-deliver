import { cancelOrderSchema } from '@unideliver/shared';
import type {
  CancelOrderInput,
  CreateOrderInput,
  CustomerOrderDto,
  CustomerOrderListQuery,
  CustomerOrderPageDto,
} from '@unideliver/shared';
import { apiClient } from './client';

function queryString(query: CustomerOrderListQuery): string {
  const params = new URLSearchParams({
    page: String(query.page),
    limit: String(query.limit),
  });
  if (query.status) params.set('status', query.status);
  return params.toString();
}

export const ordersApi = {
  create: (input: CreateOrderInput, idempotencyKey: string) =>
    apiClient<CustomerOrderDto>('/orders', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(input),
    }),

  listMine: (query: CustomerOrderListQuery) =>
    apiClient<CustomerOrderPageDto>(`/orders?${queryString(query)}`, { method: 'GET' }),

  getById: (id: string) =>
    apiClient<CustomerOrderDto>(`/orders/${encodeURIComponent(id)}`, { method: 'GET' }),

  cancel: (id: string, input: CancelOrderInput = {}) =>
    apiClient<CustomerOrderDto>(`/orders/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
      body: JSON.stringify(cancelOrderSchema.parse(input)),
    }),
};
