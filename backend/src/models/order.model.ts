import mongoose, { Document, Schema } from 'mongoose';
import { OrderStatus, PaymentMethod, PaymentStatus, Role } from '@unideliver/shared';

const centsValidation = {
  validator: Number.isSafeInteger,
  message: 'Amounts must be integer LKR cents.',
};

export interface IOrderItemSnapshot {
  menuItemId: mongoose.Types.ObjectId;
  name: string;
  unitPrice: number; // LKR integer minor units (cents)
  quantity: number;
  subtotal: number; // unitPrice * quantity in cents
}

export interface IOrderPricingSnapshot {
  itemsSubtotal: number;
  deliveryFee: number;
  total: number;
}

export interface IOrderDeliveryAddress {
  label: string;
  zoneName: string;
  addressLine1: string;
  landmark?: string;
  instructions?: string;
}

export interface IOrderStatusHistoryEntry {
  status: OrderStatus;
  at: Date;
  byRole: Role;
  byUserId?: mongoose.Types.ObjectId;
  note?: string;
}

export interface IOrderPaymentSnapshot {
  method: PaymentMethod;
  status: PaymentStatus;
  expected: number;
  amountCollected: number | null;
  collectedAt: Date | null;
}

export interface IOrderCancellation {
  byRole: Role;
  byUserId?: mongoose.Types.ObjectId;
  reason?: string;
  at: Date;
}

export interface IOrder extends Document {
  orderNo: string;
  customerId: mongoose.Types.ObjectId;
  restaurantId: mongoose.Types.ObjectId;
  restaurantName: string;
  riderId: mongoose.Types.ObjectId | null;
  items: IOrderItemSnapshot[];
  pricing: IOrderPricingSnapshot;
  deliveryAddress: IOrderDeliveryAddress;
  status: OrderStatus;
  statusHistory: IOrderStatusHistoryEntry[];
  payment: IOrderPaymentSnapshot;
  cancellation: IOrderCancellation | null;
  rejectedByRiderIds: mongoose.Types.ObjectId[];
  idempotencyKey: string;
  requestFingerprint: string;
  placedAt: Date;
  updatedAt: Date;
}

const OrderItemSnapshotSchema = new Schema<IOrderItemSnapshot>(
  {
    menuItemId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true },
    unitPrice: { type: Number, required: true, min: 0, validate: centsValidation },
    quantity: { type: Number, required: true, min: 1, max: 50, validate: Number.isInteger },
    subtotal: { type: Number, required: true, min: 0, validate: centsValidation },
  },
  { _id: false },
);

const OrderPricingSnapshotSchema = new Schema<IOrderPricingSnapshot>(
  {
    itemsSubtotal: { type: Number, required: true, min: 0, validate: centsValidation },
    deliveryFee: { type: Number, required: true, min: 0, validate: centsValidation },
    total: { type: Number, required: true, min: 0, validate: centsValidation },
  },
  { _id: false },
);

const OrderDeliveryAddressSchema = new Schema<IOrderDeliveryAddress>(
  {
    label: { type: String, required: true, trim: true },
    zoneName: { type: String, required: true, trim: true },
    addressLine1: { type: String, required: true, trim: true },
    landmark: { type: String, trim: true },
    instructions: { type: String, trim: true },
  },
  { _id: false },
);

const OrderStatusHistorySchema = new Schema<IOrderStatusHistoryEntry>(
  {
    status: { type: String, enum: Object.values(OrderStatus), required: true },
    at: { type: Date, required: true, default: Date.now },
    byRole: { type: String, enum: Object.values(Role), required: true },
    byUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    note: { type: String, trim: true },
  },
  { _id: false },
);

const OrderPaymentSnapshotSchema = new Schema<IOrderPaymentSnapshot>(
  {
    method: { type: String, enum: Object.values(PaymentMethod), default: PaymentMethod.COD },
    status: { type: String, enum: Object.values(PaymentStatus), default: PaymentStatus.UNPAID },
    expected: { type: Number, required: true, min: 0, validate: centsValidation },
    amountCollected: {
      type: Number,
      default: null,
      validate: (value: number | null) => value === null || Number.isSafeInteger(value),
    },
    collectedAt: { type: Date, default: null },
  },
  { _id: false },
);

const OrderCancellationSchema = new Schema<IOrderCancellation>(
  {
    byRole: { type: String, enum: Object.values(Role), required: true },
    byUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    reason: { type: String, trim: true },
    at: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const OrderSchema = new Schema<IOrder>(
  {
    orderNo: { type: String, required: true, unique: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true, immutable: true },
    restaurantId: { type: Schema.Types.ObjectId, required: true, index: true, immutable: true },
    restaurantName: { type: String, required: true, trim: true, immutable: true },
    riderId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    items: { type: [OrderItemSnapshotSchema], required: true, immutable: true },
    pricing: { type: OrderPricingSnapshotSchema, required: true, immutable: true },
    deliveryAddress: { type: OrderDeliveryAddressSchema, required: true, immutable: true },
    status: {
      type: String,
      enum: Object.values(OrderStatus),
      default: OrderStatus.PENDING,
      index: true,
    },
    statusHistory: { type: [OrderStatusHistorySchema], required: true, default: [] },
    payment: { type: OrderPaymentSnapshotSchema, required: true },
    cancellation: { type: OrderCancellationSchema, default: null },
    rejectedByRiderIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
      index: true,
    },
    idempotencyKey: { type: String, required: true, trim: true, immutable: true, select: false },
    requestFingerprint: { type: String, required: true, immutable: true, select: false },
  },
  {
    timestamps: { createdAt: 'placedAt', updatedAt: 'updatedAt' },
    versionKey: false,
  },
);

// Prevent duplicate orders for retries with the same customer + idempotencyKey
OrderSchema.index({ customerId: 1, idempotencyKey: 1 }, { unique: true });

export const OrderModel = mongoose.model<IOrder>('Order', OrderSchema);