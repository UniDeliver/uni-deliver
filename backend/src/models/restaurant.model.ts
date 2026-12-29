import mongoose, { Document, Schema } from 'mongoose';

export interface IRestaurant extends Document {
  name: string;
  phone: string;
  address: string;
  area: string;
  categories: string[];
  imageUrl?: string;
  imagePublicId?: string;
  isActive: boolean;
  isOpen: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const RestaurantSchema = new Schema<IRestaurant>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    address: {
      type: String,
      required: true,
      trim: true,
    },
    area: {
      type: String,
      required: true,
      trim: true,
    },
    categories: {
      type: [String],
      default: [],
    },
    imageUrl: {
      type: String,
      trim: true,
    },
    imagePublicId: {
      type: String,
      trim: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    isOpen: {
      type: Boolean,
      default: false,
      required: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes matching architecture.md
RestaurantSchema.index({ isActive: 1, isOpen: 1 });

RestaurantSchema.index({
  name: 'text',
  categories: 'text',
});

export const RestaurantModel = mongoose.model<IRestaurant>(
  'Restaurant',
  RestaurantSchema
);