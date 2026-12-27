import { z } from 'zod';
import { localDateSchema } from './admin.schema';

/**
 * Customer feedback / complaint contract (SHA-1).
 * Spec: docs/admin/SHA-1-feedback-contract.md
 */

export const FEEDBACK_KINDS = ['complaint', 'feedback', 'suggestion'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_TOPICS = [
  'late_delivery',
  'missing_item',
  'wrong_item',
  'food_quality',
  'rider_behaviour',
  'payment',
  'app_problem',
  'other',
] as const;
export type FeedbackTopic = (typeof FEEDBACK_TOPICS)[number];

export const FEEDBACK_STATUSES = ['open', 'in_review', 'resolved', 'closed', 'dismissed'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const FEEDBACK_PRIORITIES = ['low', 'normal', 'high'] as const;
export type FeedbackPriority = (typeof FEEDBACK_PRIORITIES)[number];

export const FEEDBACK_MESSAGE_MIN = 10;
export const FEEDBACK_MESSAGE_MAX = 1000;
export const FEEDBACK_REOPEN_DAYS = 7;
export const FEEDBACK_DAILY_LIMIT = 5;

/** Allowed admin-driven status changes. Customer follow-ups reopen resolved → in_review on the server. */
export const FEEDBACK_TRANSITIONS: Readonly<Record<FeedbackStatus, readonly FeedbackStatus[]>> = {
  open: ['in_review', 'resolved', 'dismissed'],
  in_review: ['resolved', 'dismissed'],
  resolved: ['in_review', 'closed'],
  closed: [],
  dismissed: [],
};

export function canTransitionFeedback(from: FeedbackStatus, to: FeedbackStatus): boolean {
  return FEEDBACK_TRANSITIONS[from].includes(to);
}

const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

const messageSchema = z
  .string()
  .trim()
  .min(FEEDBACK_MESSAGE_MIN, `Please write at least ${FEEDBACK_MESSAGE_MIN} characters`)
  .max(FEEDBACK_MESSAGE_MAX, `Please keep it under ${FEEDBACK_MESSAGE_MAX} characters`);

/** F1 POST /feedback */
export const createFeedbackSchema = z
  .object({
    kind: z.enum(FEEDBACK_KINDS),
    topic: z.enum(FEEDBACK_TOPICS),
    orderId: objectIdSchema.optional(),
    rating: z.number().int().min(1).max(5).optional(),
    message: messageSchema,
  })
  .superRefine((val, ctx) => {
    if (val.rating !== undefined && val.kind !== 'feedback') {
      ctx.addIssue({ code: 'custom', path: ['rating'], message: 'Rating is only allowed for feedback' });
    }
  });
export type CreateFeedbackInput = z.infer<typeof createFeedbackSchema>;

/** F4 POST /feedback/:id/messages */
export const feedbackFollowUpSchema = z.object({
  message: z.string().trim().min(1).max(FEEDBACK_MESSAGE_MAX),
});
export type FeedbackFollowUpInput = z.infer<typeof feedbackFollowUpSchema>;

/** F5 GET /admin/feedback. `status` accepts one value or a comma list, e.g. `open,in_review`. */
export const adminFeedbackQuerySchema = z.object({
  status: z
    .preprocess(
      v => (typeof v === 'string' ? v.split(',').map(s => s.trim()).filter(Boolean) : v),
      z.array(z.enum(FEEDBACK_STATUSES)).min(1),
    )
    .optional(),
  kind: z.enum(FEEDBACK_KINDS).optional(),
  topic: z.enum(FEEDBACK_TOPICS).optional(),
  priority: z.enum(FEEDBACK_PRIORITIES).optional(),
  orderNo: z.string().trim().max(32).optional(),
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).superRefine((val, ctx) => {
  if (val.from && val.to && val.from > val.to) {
    ctx.addIssue({ code: 'custom', path: ['from'], message: '`from` must not be after `to`' });
  }
});
export type AdminFeedbackQuery = z.infer<typeof adminFeedbackQuerySchema>;

/** F6 PATCH /admin/feedback/:id */
export const adminUpdateFeedbackSchema = z
  .object({
    status: z.enum(FEEDBACK_STATUSES).optional(),
    priority: z.enum(FEEDBACK_PRIORITIES).optional(),
    expectedStatus: z.enum(FEEDBACK_STATUSES).optional(),
    resolutionSummary: z.string().trim().min(1).max(500).optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.status === undefined && val.priority === undefined) {
      ctx.addIssue({ code: 'custom', message: 'Send a status or a priority' });
    }
    if (val.status === 'resolved' && !val.resolutionSummary) {
      ctx.addIssue({ code: 'custom', path: ['resolutionSummary'], message: 'Resolution summary is required' });
    }
    if (val.status === 'dismissed' && !val.reason) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Reason is required' });
    }
  });
export type AdminUpdateFeedbackInput = z.infer<typeof adminUpdateFeedbackSchema>;

/** F7 POST /admin/feedback/:id/responses */
export const adminFeedbackResponseSchema = z.object({
  message: z.string().trim().min(1).max(FEEDBACK_MESSAGE_MAX),
  visibleToCustomer: z.boolean(),
});
export type AdminFeedbackResponseInput = z.infer<typeof adminFeedbackResponseSchema>;

export interface FeedbackThreadEntryDto {
  byRole: 'customer' | 'admin';
  message: string;
  at: string;
  /** Present only in admin responses. */
  visibleToCustomer?: boolean;
}

export interface FeedbackDto {
  id: string;
  ticketNo: string;
  kind: FeedbackKind;
  topic: FeedbackTopic;
  orderId?: string;
  orderNo?: string;
  rating?: number;
  message: string;
  status: FeedbackStatus;
  /** Present only in admin responses. */
  priority?: FeedbackPriority;
  thread: FeedbackThreadEntryDto[];
  resolutionSummary?: string;
  /** Present only in admin responses. */
  customerName?: string;
  /** Present only in admin responses. */
  statusHistory?: { status: FeedbackStatus; at: string; byRole: 'customer' | 'admin'; note?: string }[];
  createdAt: string;
  updatedAt: string;
}
