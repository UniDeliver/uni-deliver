import { AdminAvailableRiderDto, OrderStatus } from '@unideliver/shared';
import { adminApiClient } from '../../lib/api';

/**
 * Admin order actions (docs/admin/SHA-1-operations-and-reconciliation.md §2).
 *
 * The admin website only decides which buttons to show; the rules themselves live in the
 * owners' services. These adapters call those services and send `expectedStatus`, so a
 * stale screen gets a 409 instead of overwriting a newer change.
 */

/**
 * Which backend endpoints the buttons may use. Each owner's part is turned on separately: set it to
 * true once that endpoint is merged into `develop`.
 */
export const ORDER_ENDPOINTS_LIVE = {
  /** PATCH /admin/orders/:id/assign and GET /admin/riders?available=true: Subasinghe (SUB-1). */
  assignment: false,
  /** PATCH /admin/orders/:id/status: Uthkarsha (UTH-1). */
  status: false,
};

export type OrderActionId = 'assign' | 'reassign' | 'mark_preparing' | 'cancel' | 'advance';

export interface OrderActionSpec {
  id: OrderActionId;
  label: string;
  owner: 'Subasinghe (SUB-1)' | 'Uthkarsha (UTH-1)';
  /** The endpoint this action needs. */
  endpoint: keyof typeof ORDER_ENDPOINTS_LIVE;
  reasonRequired: boolean;
  /** The admin must choose a rider before confirming. */
  needsRider?: boolean;
  danger?: boolean;
}

const SPECS: Record<OrderActionId, OrderActionSpec> = {
  assign: { id: 'assign', label: 'Assign rider', owner: 'Subasinghe (SUB-1)', endpoint: 'assignment', reasonRequired: false, needsRider: true },
  reassign: { id: 'reassign', label: 'Reassign rider', owner: 'Subasinghe (SUB-1)', endpoint: 'assignment', reasonRequired: true, needsRider: true },
  mark_preparing: { id: 'mark_preparing', label: 'Mark preparing', owner: 'Uthkarsha (UTH-1)', endpoint: 'status', reasonRequired: false },
  cancel: { id: 'cancel', label: 'Cancel order', owner: 'Uthkarsha (UTH-1)', endpoint: 'status', reasonRequired: true, danger: true },
  advance: { id: 'advance', label: 'Advance status', owner: 'Uthkarsha (UTH-1)', endpoint: 'status', reasonRequired: true },
};

/**
 * Which actions the admin may try for an order in `status` (§2 "Shown when").
 *
 * There is no "unassign": `ORDER_TRANSITIONS` in @unideliver/shared does not allow
 * accepted → pending. Use reassign instead.
 */
export function allowedOrderActions(status: OrderStatus, hasRider: boolean): OrderActionSpec[] {
  const ids: OrderActionId[] = [];
  if (status === OrderStatus.PENDING && !hasRider) ids.push('assign');
  if (hasRider && (status === OrderStatus.ACCEPTED || status === OrderStatus.PREPARING)) ids.push('reassign');
  if (status === OrderStatus.ACCEPTED) ids.push('unassign', 'mark_preparing');
  if (status === OrderStatus.PREPARING || status === OrderStatus.PICKED_UP) ids.push('advance');
  if (status === OrderStatus.PENDING || status === OrderStatus.ACCEPTED || status === OrderStatus.PREPARING) ids.push('cancel');
  return ids.map(id => SPECS[id]);
}

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  [OrderStatus.PREPARING]: OrderStatus.PICKED_UP,
  [OrderStatus.PICKED_UP]: OrderStatus.OUT_FOR_DELIVERY,
};

export interface OrderActionInput {
  orderId: string;
  expectedStatus: OrderStatus;
  reason?: string;
  /** The rider to give the order to (assign and reassign). */
  riderId?: string;
  expectedRiderId?: string;
}

/** Riders the admin can choose from. */
export const listAvailableRiders = (token: string | null) =>
  adminApiClient<AdminAvailableRiderDto[]>('/admin/riders?available=true', token);

/** Calls the owning service; see §5 of the operations spec. */
export async function runOrderAction(token: string | null, action: OrderActionId, input: OrderActionInput): Promise<void> {
  const id = encodeURIComponent(input.orderId);
  const send = (path: string, body: object) =>
    adminApiClient<unknown>(path, token, { method: 'PATCH', body: JSON.stringify(body) });

  switch (action) {
    case 'assign':
    case 'reassign':
      if (!input.riderId) throw new Error('Choose an eligible rider before assigning this order.');
      await send(`/admin/orders/${id}/assign`, {
        riderId: input.riderId,
        expectedStatus: input.expectedStatus,
        ...(action === 'reassign' ? {
          expectedRiderId: input.expectedRiderId,
          reason: input.reason,
        } : {}),
      });
      return;
    case 'reassign':
      if (!input.riderId) throw new Error('Choose a rider first');
      await send(`/admin/orders/${id}/assign`, {
        riderId: input.riderId,
        expectedStatus: input.expectedStatus,
        expectedRiderId: input.currentRiderId,
        reason: input.reason,
      });
      return;
    case 'mark_preparing':
      await send(`/admin/orders/${id}/status`, { to: OrderStatus.PREPARING, expectedStatus: input.expectedStatus });
      return;
    case 'cancel':
      await send(`/admin/orders/${id}/status`, { to: OrderStatus.CANCELLED, expectedStatus: input.expectedStatus, reason: input.reason });
      return;
    case 'advance': {
      const to = NEXT_STATUS[input.expectedStatus];
      if (!to) throw new Error(`No next status after ${input.expectedStatus}`);
      await send(`/admin/orders/${id}/status`, { to, expectedStatus: input.expectedStatus, reason: input.reason });
      return;
    }
  }
}
