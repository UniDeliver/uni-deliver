import {
  acceptRiderOrderSchema,
  collectCodPaymentSchema,
  rejectRiderOrderSchema,
  updateOrderStatusSchema,
} from '@unideliver/shared';
import type {
  CodPaymentRecordDto,
  CollectCodPaymentInput,
  OrderInvoiceDto,
  RiderActiveOrderDto,
  RiderAvailableOrderDto,
  RiderPaymentHistoryQuery,
  RiderPaymentHistoryResponseDto,
  UpdateOrderStatusInput,
} from '@unideliver/shared';
import { apiClient } from './client';

export const riderApi = {
  listAvailable: () =>
    apiClient<{ items: RiderAvailableOrderDto[] }>('/rider/orders/available'),

  listActive: () =>
    apiClient<{ items: RiderActiveOrderDto[] }>('/rider/orders/active'),

  getActive: (id: string) =>
    apiClient<RiderActiveOrderDto>(`/rider/orders/${encodeURIComponent(id)}`),

  /** POST /rider/orders/:id/accept */
  accept: (id: string) =>
    apiClient<null>(`/rider/orders/${encodeURIComponent(id)}/accept`, {
      method: 'POST',
      body: JSON.stringify(acceptRiderOrderSchema.parse({})),
    }),

  /** POST /rider/orders/:id/reject */
  reject: (id: string) =>
    apiClient<null>(`/rider/orders/${encodeURIComponent(id)}/reject`, {
      method: 'POST',
      body: JSON.stringify(rejectRiderOrderSchema.parse({})),
    }),

  /** PATCH /rider/orders/:id/status */
  updateStatus: (id: string, input: UpdateOrderStatusInput) =>
    apiClient<null>(`/rider/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(updateOrderStatusSchema.parse(input)),
    }),

  /** POST /rider/orders/:orderId/collect-payment */
  collectPayment: (orderId: string, input: CollectCodPaymentInput) =>
    apiClient<CodPaymentRecordDto>(
      `/rider/orders/${encodeURIComponent(orderId)}/collect-payment`,
      {
        method: 'POST',
        body: JSON.stringify(collectCodPaymentSchema.parse(input)),
      },
    ),

  /** GET /rider/payments/history */
  getPaymentHistory: (query?: Partial<Pick<RiderPaymentHistoryQuery, 'from' | 'to' | 'page' | 'limit'>>) => {
    const params = new URLSearchParams();
    if (query?.from) params.set('from', query.from);
    if (query?.to) params.set('to', query.to);
    if (query?.page) params.set('page', String(query.page));
    if (query?.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return apiClient<RiderPaymentHistoryResponseDto>(
      `/rider/payments/history${qs ? `?${qs}` : ''}`,
    );
  },

  /** GET /orders/:orderId/invoice */
  getOrderInvoice: (orderId: string) =>
    apiClient<OrderInvoiceDto>(`/orders/${encodeURIComponent(orderId)}/invoice`),
};
