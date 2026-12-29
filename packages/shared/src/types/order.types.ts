import { OrderStatus, PaymentMethod, PaymentStatus, Role } from '../enums';

/** Immutable item snapshot stored at order placement (money in LKR cents). */
export interface OrderItemSnapshotDto {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

/** Immutable pricing breakdown in LKR integer cents. */
export interface OrderPricingSnapshotDto {
  itemsSubtotal: number;
  deliveryFee: number;
  total: number;
}

export interface OrderDeliveryAddressDto {
  label: string;
  zoneName: string;
  addressLine1: string;
  landmark?: string;
  instructions?: string;
}

export interface OrderStatusHistoryEntryDto {
  status: OrderStatus;
  at: string;
  byRole: Role;
  note?: string;
}

export interface OrderPaymentSnapshotDto {
  method: PaymentMethod;
  status: PaymentStatus;
  expected: number;
  amountCollected: number | null;
  collectedAt: string | null;
}

export interface OrderCancellationDto {
  byRole: Role;
  reason?: string;
  at: string;
}

/** Full Order DTO returned to customer tracking & detail views. */
export interface OrderDto {
  id: string;
  orderNo: string;
  customerId: string;
  restaurantId: string;
  restaurantName: string;
  rider: {
    id: string;
    name: string;
    phone: string;
    vehicleNo: string;
  } | null;
  items: OrderItemSnapshotDto[];
  pricing: OrderPricingSnapshotDto;
  deliveryAddress: OrderDeliveryAddressDto;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryEntryDto[];
  payment: OrderPaymentSnapshotDto;
  cancellation: OrderCancellationDto | null;
  idempotencyKey: string;
  placedAt: string;
  updatedAt: string;
}

/** Minimal non-sensitive request payload visible to riders before acceptance (SUB-1). */
export interface RiderAvailableOrderDto {
  id: string;
  orderNo: string;
  restaurantId: string;
  restaurantName: string;
  zoneName: string;
  itemCount: number;
  deliveryFee: number;
  total: number;
  placedAt: string;
}

/** Safe delivery projection for a rider who is currently assigned to the order. */
export interface RiderActiveOrderDto {
  id: string;
  orderNo: string;
  restaurantName: string;
  items: OrderItemSnapshotDto[];
  pricing: OrderPricingSnapshotDto;
  deliveryAddress: OrderDeliveryAddressDto;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryEntryDto[];
  payment: OrderPaymentSnapshotDto;
  cancellation: OrderCancellationDto | null;
  placedAt: string;
  updatedAt: string;
}