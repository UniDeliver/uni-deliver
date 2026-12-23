import mongoose, { Document, Schema } from 'mongoose';

export interface IDeliveryZone {
  _id?: mongoose.Types.ObjectId;
  name: string;
  fee: number;
  isActive: boolean;
}

export interface IServiceHours {
  open: string;
  close: string;
  timezone: string;
}

export interface ISettings {
  _id: string;
  deliveryZones: IDeliveryZone[];
  cancellationWindowMinutes: number;
  serviceHours: IServiceHours;
  isAcceptingOrders: boolean;
  minOrderAmount?: number;
  riderEarningPercentOfFee: number;
  createdAt: Date;
  updatedAt: Date;
}

const DeliveryZoneSchema = new Schema<IDeliveryZone>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    fee: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: 'Fee must be an integer in cents',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { _id: true }
);

const ServiceHoursSchema = new Schema<IServiceHours>(
  {
    open: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    close: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    timezone: {
      type: String,
      default: 'Asia/Colombo',
      enum: ['Asia/Colombo'],
      required: true,
    },
  },
  { _id: false }
);

const SettingsSchema = new Schema<ISettings>(
  {
    _id: {
      type: String,
      default: 'global',
      enum: ['global'],
    },
    deliveryZones: {
      type: [DeliveryZoneSchema],
      default: [],
    },
    cancellationWindowMinutes: {
      type: Number,
      default: 5,
      min: 0,
      validate: Number.isSafeInteger,
    },
    serviceHours: {
      type: ServiceHoursSchema,
      required: true,
    },
    isAcceptingOrders: {
      type: Boolean,
      default: false,
    },
    minOrderAmount: {
      type: Number,
      min: 0,
      validate: Number.isSafeInteger,
    },
    riderEarningPercentOfFee: {
      type: Number,
      default: 100,
      min: 0,
      max: 100,
    },
  },
  {
    timestamps: true,
  }
);

export const SettingsModel = mongoose.model<ISettings>(
  'Settings',
  SettingsSchema,
  'settings' 
);