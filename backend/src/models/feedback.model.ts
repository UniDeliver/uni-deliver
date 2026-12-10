import mongoose, { Document, Schema } from 'mongoose';
import {
  FEEDBACK_KINDS,
  FEEDBACK_PRIORITIES,
  FEEDBACK_STATUSES,
  FEEDBACK_TOPICS,
  FeedbackKind,
  FeedbackPriority,
  FeedbackStatus,
  FeedbackTopic,
} from '@unideliver/shared';

/** `feedback` collection. Spec: docs/admin/SHA-1-feedback-contract.md §2. */

export type FeedbackActorRole = 'customer' | 'admin';

export interface IFeedbackThreadEntry {
  byRole: FeedbackActorRole;
  byUserId: mongoose.Types.ObjectId;
  message: string;
  visibleToCustomer: boolean;
  at: Date;
}

export interface IFeedbackStatusEntry {
  status: FeedbackStatus;
  at: Date;
  byUserId: mongoose.Types.ObjectId;
  byRole: FeedbackActorRole;
  note?: string;
}

export interface IFeedback extends Document {
  ticketNo: string;
  customerId: mongoose.Types.ObjectId;
  orderId?: mongoose.Types.ObjectId;
  orderNo?: string;
  kind: FeedbackKind;
  topic: FeedbackTopic;
  rating?: number;
  message: string;
  status: FeedbackStatus;
  priority: FeedbackPriority;
  /** 0 low, 1 normal, 2 high: lets the admin queue sort by priority. */
  priorityRank: number;
  thread: IFeedbackThreadEntry[];
  statusHistory: IFeedbackStatusEntry[];
  resolutionSummary?: string;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ThreadSchema = new Schema<IFeedbackThreadEntry>(
  {
    byRole: { type: String, enum: ['customer', 'admin'], required: true },
    byUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String, required: true },
    visibleToCustomer: { type: Boolean, required: true },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const StatusSchema = new Schema<IFeedbackStatusEntry>(
  {
    status: { type: String, enum: FEEDBACK_STATUSES, required: true },
    at: { type: Date, required: true },
    byUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    byRole: { type: String, enum: ['customer', 'admin'], required: true },
    note: { type: String },
  },
  { _id: false },
);

const FeedbackSchema = new Schema<IFeedback>(
  {
    ticketNo: { type: String, required: true, unique: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order' },
    orderNo: { type: String },
    kind: { type: String, enum: FEEDBACK_KINDS, required: true },
    topic: { type: String, enum: FEEDBACK_TOPICS, required: true },
    rating: { type: Number, min: 1, max: 5 },
    message: { type: String, required: true },
    status: { type: String, enum: FEEDBACK_STATUSES, required: true, default: 'open' },
    priority: { type: String, enum: FEEDBACK_PRIORITIES, required: true },
    priorityRank: { type: Number, required: true },
    thread: { type: [ThreadSchema], default: [] },
    statusHistory: { type: [StatusSchema], default: [] },
    resolutionSummary: { type: String },
    resolvedAt: { type: Date },
  },
  { timestamps: true, versionKey: false, collection: 'feedback' },
);

FeedbackSchema.index({ customerId: 1, createdAt: -1 });
FeedbackSchema.index({ status: 1, priorityRank: -1, createdAt: 1 });
FeedbackSchema.index({ orderId: 1 });

export const FeedbackModel = mongoose.model<IFeedback>('Feedback', FeedbackSchema);
