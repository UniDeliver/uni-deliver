import { z } from 'zod';
import { OrderStatus, Role } from '../enums';
import type {
  OrderCancellationDto,
  OrderDeliveryAddressDto,
  OrderItemSnapshotDto,
  OrderPaymentSnapshotDto,
  OrderPricingSnapshotDto,
  OrderStatusHistoryEntryDto,
} from '../types/order.types';

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const orderStatuses = Object.values(OrderStatus) as [OrderStatus, ...OrderStatus[]];

export const ORDER_ITEM_MAX_QUANTITY = 50;

/** Checkout item shape; client-supplied prices are intentionally excluded. */
export const orderItemInputSchema = z
  .object({
    menuItemId: objectIdSchema,
    quantity: z.number().int().min(1).max(ORDER_ITEM_MAX_QUANTITY),
  })
  .strict();

/** Server-owned delivery-address snapshot shape. */
export const orderDeliveryAddressSchema = z
  .object({
    label: z.string().trim().min(1).max(60),
    zoneName: z.string().trim().min(1).max(64),
    addressLine1: z.string().trim().min(1).max(200),
    landmark: z.string().trim().max(120).optional(),
    instructions: z.string().trim().max(240).optional(),
  })
  .strict();

export const createOrderSchema = z
  .object({
    items: z.array(orderItemInputSchema).min(1).max(50),
    deliveryAddressId: objectIdSchema.optional(),
  })
  .strict()
  .superRefine(({ items }, ctx) => {
    const ids = new Set<string>();
    for (const [index, item] of items.entries()) {
      if (ids.has(item.menuItemId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['items', index, 'menuItemId'],
          message: 'Each menu item can only appear once',
        });
      }
      ids.add(item.menuItemId);
    }
  });
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

/** POST /api/v1/rider/orders/:id/accept; identity comes from the authenticated rider. */
export const acceptRiderOrderSchema = z.object({}).strict();

/** POST /api/v1/rider/orders/:id/reject; identity comes from the authenticated rider. */
export const rejectRiderOrderSchema = z.object({}).strict();

/** PATCH /api/v1/rider/orders/:id/status; identity comes from the authenticated rider. */
export const updateOrderStatusSchema = z
  .object({
    status: z.enum(orderStatuses),
    expectedStatus: z.enum(orderStatuses),
    note: z.string().trim().max(240).optional(),
  })
  .strict();
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

export const ACTIVE_DELIVERY_STATUSES: readonly OrderStatus[] = [
  OrderStatus.ACCEPTED,
  OrderStatus.PREPARING,
  OrderStatus.PICKED_UP,
  OrderStatus.OUT_FOR_DELIVERY,
];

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

export const customerOrderListQuerySchema = z.object({
  status: z.enum(orderStatuses).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CustomerOrderListQuery = z.infer<typeof customerOrderListQuerySchema>;

export const cancelOrderSchema = z
  .object({
    reason: z.string().trim().min(3).max(240).optional(),
  })
  .strict()
  .default({});
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;

export type OrderItemDto = OrderItemSnapshotDto;
export type OrderStatusHistoryDto = OrderStatusHistoryEntryDto;

/** Monetary fields in customer order DTOs use integer LKR minor units (cents). */
export interface CustomerOrderDto {
  id: string;
  orderNo: string;
  placedAt: string;
  status: OrderStatus;
  restaurantName: string;
  items: OrderItemDto[];
  pricing: OrderPricingSnapshotDto;
  deliveryAddress: OrderDeliveryAddressDto;
  payment: OrderPaymentSnapshotDto;
  statusHistory: OrderStatusHistoryDto[];
  cancellation: OrderCancellationDto | null;
}

export type CustomerOrderListItemDto = Pick<
  CustomerOrderDto,
  'id' | 'orderNo' | 'placedAt' | 'status' | 'restaurantName' | 'pricing' | 'payment' | 'items'
>;

export interface CustomerOrderPageDto {
  items: CustomerOrderListItemDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
  };
}
