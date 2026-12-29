import { z } from 'zod';
import { AccountStatus, OrderStatus, PaymentStatus, Role } from '../enums';
import { RECONCILIATION_STATES } from './payment.schema';

/**
 * KIR-1 Realtime (Socket.IO) & Push (FCM / Expo) notification contracts
 * (docs/payments/KIR-1-notifications-and-providers-contract.md).
 *
 * Payloads are intentionally minimal and strict so PII (customer phone numbers,
 * full street/room addresses, tokens) is never broadcast over events or push data.
 */

const objectIdRegex = /^[a-fA-F0-9]{24}$/;
const objectIdSchema = z.string().regex(objectIdRegex, 'Must be a valid 24-character hex ObjectId');
const isoTimestampSchema = z.string().datetime({ offset: true });

export const SOCKET_EVENTS = {
  ORDER_NEW: 'order:new',
  ORDER_UPDATED: 'order:updated',
  ORDER_TAKEN: 'order:taken',
  ORDER_CANCELLED: 'order:cancelled',
  PAYMENT_COLLECTED: 'payment:collected',
  PAYMENT_CORRECTED: 'payment:corrected',
} as const;

export type SocketEventName = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

export const PUSH_NOTIFICATION_TYPES = {
  ORDER_NEW: 'order_new',
  ORDER_ACCEPTED: 'order_accepted',
  ORDER_ASSIGNED: 'order_assigned',
  ORDER_PICKED_UP: 'order_picked_up',
  ORDER_OUT_FOR_DELIVERY: 'order_out_for_delivery',
  ORDER_DELIVERED: 'order_delivered',
  ORDER_CANCELLED: 'order_cancelled',
  PAYMENT_COLLECTED: 'payment_collected',
} as const;

export type PushNotificationType =
  (typeof PUSH_NOTIFICATION_TYPES)[keyof typeof PUSH_NOTIFICATION_TYPES];

export const RIDERS_ROOM = 'riders' as const;
export const ADMINS_ROOM = 'admins' as const;

export function userRoom(userId: string): `user:${string}` {
  return `user:${userId}`;
}

/**
 * Authoritative Socket.IO room assignment based on verified account role and active status.
 * Suspended accounts receive no rooms and must be rejected at handshake.
 */
export function authorizedRoomsForUser(user: {
  userId: string;
  role: Role;
  status: AccountStatus;
}): string[] {
  if (user.status !== AccountStatus.ACTIVE || !objectIdRegex.test(user.userId)) {
    return [];
  }

  const rooms: string[] = [userRoom(user.userId)];
  if (user.role === Role.RIDER) rooms.push(RIDERS_ROOM);
  if (user.role === Role.ADMIN) rooms.push(ADMINS_ROOM);
  return rooms;
}

const baseEventFields = {
  eventId: z.string().trim().min(8).max(128),
  occurredAt: isoTimestampSchema,
  orderId: objectIdSchema,
};

export const orderNewEventSchema = z
  .object({
    ...baseEventFields,
    orderNo: z.string().trim().min(1).max(64),
    restaurantName: z.string().trim().min(1).max(120),
    zoneName: z.string().trim().min(1).max(100),
    deliveryFee: z.number().int().nonnegative().safe(),
    total: z.number().int().nonnegative().safe(),
  })
  .strict();

export type OrderNewEventDto = z.infer<typeof orderNewEventSchema>;

export const orderUpdatedEventSchema = z
  .object({
    ...baseEventFields,
    orderNo: z.string().trim().min(1).max(64),
    status: z.nativeEnum(OrderStatus),
    riderId: objectIdSchema.nullable(),
  })
  .strict();

export type OrderUpdatedEventDto = z.infer<typeof orderUpdatedEventSchema>;

export const orderTakenEventSchema = z
  .object({
    ...baseEventFields,
    riderId: objectIdSchema,
  })
  .strict();

export type OrderTakenEventDto = z.infer<typeof orderTakenEventSchema>;

export const orderCancelledEventSchema = z
  .object({
    ...baseEventFields,
    cancelledByRole: z.enum([Role.CUSTOMER, Role.ADMIN]),
  })
  .strict();

export type OrderCancelledEventDto = z.infer<typeof orderCancelledEventSchema>;

export const paymentCollectedEventSchema = z
  .object({
    ...baseEventFields,
    orderNo: z.string().trim().min(1).max(64),
    amountCollected: z.number().int().nonnegative().safe(),
    netCollected: z.number().int().nonnegative().safe(),
    paymentStatus: z.literal(PaymentStatus.COLLECTED),
  })
  .strict();

export type PaymentCollectedEventDto = z.infer<typeof paymentCollectedEventSchema>;

export const paymentCorrectedEventSchema = z
  .object({
    ...baseEventFields,
    orderNo: z.string().trim().min(1).max(64),
    netCollected: z.number().int().nonnegative().safe(),
    reconciliationState: z.enum(RECONCILIATION_STATES),
  })
  .strict();

export type PaymentCorrectedEventDto = z.infer<typeof paymentCorrectedEventSchema>;

/** Minimal deep-link data attached to FCM / Expo push notifications. */
export const pushNotificationDataSchema = z
  .object({
    type: z.nativeEnum(PUSH_NOTIFICATION_TYPES),
    eventId: z.string().trim().min(8).max(128),
    orderId: objectIdSchema,
    orderNo: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export type PushNotificationDataDto = z.infer<typeof pushNotificationDataSchema>;
