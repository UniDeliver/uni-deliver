import { z } from 'zod';
import { OrderStatus, PaymentMethod, PaymentStatus, Role } from '../enums';

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const orderStatuses = Object.values(OrderStatus) as [OrderStatus, ...OrderStatus[]];

export const ORDER_ITEM_MAX_QUANTITY = 50;

export const createOrderSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            menuItemId: objectIdSchema,
            quantity: z.number().int().min(1).max(ORDER_ITEM_MAX_QUANTITY),
          })
          .strict(),
      )
      .min(1)
      .max(50),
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

export const customerOrderListQuerySchema = z.object({
  status: z.enum(orderStatuses).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CustomerOrderListQuery = z.infer<typeof customerOrderListQuerySchema>;

export const cancelOrderSchema = z
  .object({
    reason: z.string().trim().min(1).max(300).optional(),
  })
  .strict()
  .default({});
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;

export interface OrderItemDto {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface OrderStatusHistoryDto {
  status: OrderStatus;
  at: string;
  byRole: Role;
  note?: string;
}

export interface OrderDeliveryAddressDto {
  label: string;
  zoneName: string;
  addressLine1: string;
  landmark?: string;
  instructions?: string;
}

export interface CustomerOrderDto {
  id: string;
  orderNo: string;
  placedAt: string;
  status: OrderStatus;
  restaurantName: string;
  items: OrderItemDto[];
  pricing: {
    itemsSubtotal: number;
    deliveryFee: number;
    total: number;
  };
  deliveryAddress: OrderDeliveryAddressDto;
  payment: {
    method: PaymentMethod;
    status: PaymentStatus;
    expected: number;
    amountCollected: number | null;
    collectedAt: string | null;
  };
  statusHistory: OrderStatusHistoryDto[];
  cancellation: {
    byRole: Role;
    reason?: string;
    at: string;
  } | null;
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
