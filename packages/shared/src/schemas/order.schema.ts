import { z } from 'zod';
import { OrderStatus, PaymentMethod, PaymentStatus, Role } from '../enums';

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

/**
 * Order Lifecycle Transition Matrix 
 * Defines allowed next states and which roles can trigger each transition.
 */
export const ORDER_TRANSITIONS: Record<
  OrderStatus,
  Partial<Record<OrderStatus, readonly Role[]>>
> = {
  [OrderStatus.PENDING]: {
    [OrderStatus.ACCEPTED]: [Role.RIDER, Role.ADMIN],
    [OrderStatus.CANCELLED]: [Role.CUSTOMER, Role.ADMIN],
  },
  [OrderStatus.ACCEPTED]: {
    [OrderStatus.PREPARING]: [Role.ADMIN, Role.RIDER],
    [OrderStatus.CANCELLED]: [Role.ADMIN],
  },
  [OrderStatus.PREPARING]: {
    [OrderStatus.PICKED_UP]: [Role.RIDER, Role.ADMIN],
    [OrderStatus.CANCELLED]: [Role.ADMIN],
  },
  [OrderStatus.PICKED_UP]: {
    [OrderStatus.OUT_FOR_DELIVERY]: [Role.RIDER, Role.ADMIN],
  },
  [OrderStatus.OUT_FOR_DELIVERY]: {
    [OrderStatus.DELIVERED]: [Role.RIDER, Role.ADMIN],
  },
  [OrderStatus.DELIVERED]: {},
  [OrderStatus.CANCELLED]: {},
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
  actorRole: Role,
): boolean {
  const allowedRoles = ORDER_TRANSITIONS[from]?.[to];
  return Array.isArray(allowedRoles) && allowedRoles.includes(actorRole);
}

/** Cart & Checkout item input */
export const orderItemInputSchema = z.object({
  menuItemId: objectIdSchema,
  quantity: z.number().int().min(1).max(50),
});

/** Delivery address snapshot at checkout */
export const orderDeliveryAddressSchema = z.object({
  label: z.string().trim().min(1).max(60),
  zoneName: z.string().trim().min(1).max(64),
  addressLine1: z.string().trim().min(1).max(200),
  landmark: z.string().trim().max(120).optional(),
  instructions: z.string().trim().max(240).optional(),
});

/** POST /api/v1/orders (Customer checkout) */
export const createOrderSchema = z.object({
  restaurantId: objectIdSchema,
  items: z.array(orderItemInputSchema).min(1).max(30),
  deliveryAddress: orderDeliveryAddressSchema,
  paymentMethod: z.literal(PaymentMethod.COD).default(PaymentMethod.COD),
  idempotencyKey: z.string().trim().min(8).max(128),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

/** PATCH /api/v1/orders/:id/status (Rider / Admin lifecycle update) */
export const updateOrderStatusSchema = z.object({
  status: z.nativeEnum(OrderStatus),
  note: z.string().trim().max(240).optional(),
});
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

/** POST /api/v1/orders/:id/cancel (Customer in PENDING only, or Admin) */
export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(3).max(240),
});
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;

/** Customer order history query */
export const customerOrderListQuerySchema = z.object({
  status: z.nativeEnum(OrderStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type CustomerOrderListQuery = z.infer<typeof customerOrderListQuerySchema>;