import {
  acceptRiderOrderSchema,
  rejectRiderOrderSchema,
  updateOrderStatusSchema,
} from '@unideliver/shared';
import type {
  RiderActiveOrderDto,
  RiderAvailableOrderDto,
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
};
