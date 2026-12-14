import {
  FEEDBACK_REOPEN_DAYS,
  FeedbackDto,
  FeedbackKind,
  FeedbackPriority,
  FeedbackStatus,
  FeedbackTopic,
  toLocalDate,
} from '@unideliver/shared';

/**
 * Pure feedback rules (docs/admin/SHA-1-feedback-contract.md), kept free of the database so
 * they can be unit-tested.
 */

const HIGH_PRIORITY_TOPICS: readonly FeedbackTopic[] = ['payment', 'missing_item', 'rider_behaviour'];

export const PRIORITY_RANK: Record<FeedbackPriority, number> = { low: 0, normal: 1, high: 2 };

/** §2: default priority set by the server; the customer never chooses it. */
export function defaultPriority(kind: FeedbackKind, topic: FeedbackTopic): FeedbackPriority {
  if (kind !== 'complaint') return 'low';
  return HIGH_PRIORITY_TOPICS.includes(topic) ? 'high' : 'normal';
}

/** "FB-20261207-0003": local Asia/Colombo date + per-day sequence. */
export function formatTicketNo(createdAt: Date, sequence: number): string {
  return `FB-${toLocalDate(createdAt).replace(/-/g, '')}-${String(sequence).padStart(4, '0')}`;
}

export type FollowUpDecision = 'append' | 'reopen' | 'closed';

/** F4: what a customer follow-up does for a ticket in `status`. */
export function followUpDecision(status: FeedbackStatus, resolvedAt: Date | undefined, now: Date): FollowUpDecision {
  if (status === 'closed' || status === 'dismissed') return 'closed';
  if (status === 'resolved') {
    const windowMs = FEEDBACK_REOPEN_DAYS * 24 * 60 * 60 * 1000;
    if (!resolvedAt || now.getTime() - resolvedAt.getTime() > windowMs) return 'closed';
    return 'reopen';
  }
  return 'append';
}

/** The stored shape this module needs; a lean Mongoose document satisfies it. */
export interface FeedbackRecord {
  _id: { toString(): string };
  ticketNo: string;
  customerId: { toString(): string };
  orderId?: { toString(): string } | null;
  orderNo?: string | null;
  kind: FeedbackKind;
  topic: FeedbackTopic;
  rating?: number | null;
  message: string;
  status: FeedbackStatus;
  priority: FeedbackPriority;
  thread: { byRole: 'customer' | 'admin'; message: string; visibleToCustomer: boolean; at: Date }[];
  statusHistory: { status: FeedbackStatus; at: Date; byRole: 'customer' | 'admin'; note?: string | null }[];
  resolutionSummary?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function baseDto(f: FeedbackRecord): FeedbackDto {
  const dto: FeedbackDto = {
    id: f._id.toString(),
    ticketNo: f.ticketNo,
    kind: f.kind,
    topic: f.topic,
    message: f.message,
    status: f.status,
    thread: [],
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
  };
  if (f.orderId) dto.orderId = f.orderId.toString();
  if (f.orderNo) dto.orderNo = f.orderNo;
  if (f.rating != null) dto.rating = f.rating;
  if (f.resolutionSummary) dto.resolutionSummary = f.resolutionSummary;
  return dto;
}

/** F3 customer view: no internal notes, no admin identities, no priority. */
export function toCustomerFeedbackDto(f: FeedbackRecord): FeedbackDto {
  const dto = baseDto(f);
  dto.thread = f.thread
    .filter(t => t.visibleToCustomer)
    .map(t => ({ byRole: t.byRole, message: t.message, at: t.at.toISOString() }));
  return dto;
}

/** F3/F5 admin view. */
export function toAdminFeedbackDto(f: FeedbackRecord, customerName?: string): FeedbackDto {
  const dto = baseDto(f);
  dto.priority = f.priority;
  dto.thread = f.thread.map(t => ({
    byRole: t.byRole,
    message: t.message,
    at: t.at.toISOString(),
    visibleToCustomer: t.visibleToCustomer,
  }));
  dto.statusHistory = f.statusHistory.map(h => ({
    status: h.status,
    at: h.at.toISOString(),
    byRole: h.byRole,
    ...(h.note ? { note: h.note } : {}),
  }));
  if (customerName) dto.customerName = customerName;
  return dto;
}
