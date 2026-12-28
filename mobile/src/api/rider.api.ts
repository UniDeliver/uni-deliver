import {
  acceptRiderOrderSchema,
  updateOrderStatusSchema,
} from '@unideliver/shared';
import type { UpdateOrderStatusInput } from '@unideliver/shared';
import { apiClient } from './client';

export const riderApi = {
  /** POST /rider/orders/:id/accept */
  accept: (id: string) =>
    apiClient<null>(`/rider/orders/${encodeURIComponent(id)}/accept`, {
      method: 'POST',
      body: JSON.stringify(acceptRiderOrderSchema.parse({})),
    }),

  /** PATCH /rider/orders/:id/status */
  updateStatus: (id: string, input: UpdateOrderStatusInput) =>
    apiClient<null>(`/rider/orders/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(updateOrderStatusSchema.parse(input)),
    }),
};
