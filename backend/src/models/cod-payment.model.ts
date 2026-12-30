import mongoose, { Document, Schema } from 'mongoose';
import { PaymentMethod, Role } from '@unideliver/shared';

const safeIntegerCents = {
  validator: Number.isSafeInteger,
  message: 'Amount must be a safe integer in LKR cents.',
};

export interface IPaymentCorrection {
  _id: mongoose.Types.ObjectId;
  type: 'adjust' | 'reverse';
  amount: number;
  reason: string;
  byUserId: mongoose.Types.ObjectId;
  at: Date;
}

export interface ICodPayment extends Document {
  orderId: mongoose.Types.ObjectId;
  orderNo: string;
  customerId: mongoose.Types.ObjectId;
  riderId: mongoose.Types.ObjectId;
  collectionId: string;
  method: PaymentMethod;
  expected: number;
  itemsSubtotalSnapshot: number;
  deliveryFeeSnapshot: number;
  riderEarningPercentOfFeeSnapshot: number;
  riderEarning: number;
  amountCollected: number;
  collectedAt: Date;
  collectedByUserId: mongoose.Types.ObjectId;
  collectedByRole: Role.RIDER | Role.ADMIN;
  note?: string;
  corrections: IPaymentCorrection[];
  netCollected: number;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentCorrectionSchema = new Schema<IPaymentCorrection>(
  {
    type: { type: String, enum: ['adjust', 'reverse'], required: true },
    amount: {
      type: Number,
      required: true,
      validate: [
        safeIntegerCents,
        {
          validator: (n: number) => n !== 0,
          message: 'Correction amount must not be zero.',
        },
      ],
    },
    reason: { type: String, required: true, trim: true, minlength: 10, maxlength: 500 },
    byUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true, default: Date.now },
  },
  { _id: true },
);

const CodPaymentSchema = new Schema<ICodPayment>(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    orderNo: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    riderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    collectionId: {
      type: String,
      required: true,
      trim: true,
      minlength: 8,
      maxlength: 128,
    },
    method: {
      type: String,
      enum: Object.values(PaymentMethod),
      default: PaymentMethod.COD,
      required: true,
    },
    expected: { type: Number, required: true, min: 0, validate: safeIntegerCents },
    itemsSubtotalSnapshot: { type: Number, required: true, min: 0, validate: safeIntegerCents },
    deliveryFeeSnapshot: { type: Number, required: true, min: 0, validate: safeIntegerCents },
    riderEarningPercentOfFeeSnapshot: { type: Number, required: true, min: 0, max: 100 },
    riderEarning: { type: Number, required: true, min: 0, validate: safeIntegerCents },
    amountCollected: { type: Number, required: true, min: 0, validate: safeIntegerCents, immutable: true },
    collectedAt: { type: Date, required: true, default: Date.now },
    collectedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    collectedByRole: { type: String, enum: [Role.RIDER, Role.ADMIN], required: true },
    note: { type: String, trim: true, maxlength: 240 },
    corrections: { type: [PaymentCorrectionSchema], default: [] },
    netCollected: { type: Number, required: true, min: 0, validate: safeIntegerCents },
  },
  {
    timestamps: true,
  },
);

CodPaymentSchema.index({ orderId: 1 }, { unique: true });
CodPaymentSchema.index({ collectionId: 1 }, { unique: true });
CodPaymentSchema.index({ riderId: 1, collectedAt: -1 });

export const CodPaymentModel = mongoose.model<ICodPayment>(
  'CodPayment',
  CodPaymentSchema,
  'codPayments',
);
