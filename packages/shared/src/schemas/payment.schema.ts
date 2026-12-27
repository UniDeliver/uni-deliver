import { z } from 'zod';
import { localRangeDays, isLocalDate, REPORT_MAX_RANGE_DAYS } from '../reporting/time';
import { localDateSchema } from './admin.schema';

/**
 * Payment reconciliation contract for the admin website
 * (docs/admin/SHA-1-operations-and-reconciliation.md §3).
 *
 * PROPOSED: Kirisshoban owns the payment service (KIR-1/KIR-3). These endpoints do not exist
 * yet; the final rules are confirmed in KIR-1. Money is integer LKR cents.
 */

export const RECONCILIATION_STATES = ['ok', 'mismatch', 'unpaid', 'corrected'] as const;
export type ReconciliationState = (typeof RECONCILIATION_STATES)[number];

/** A correction is a new record. The original collection is never edited or deleted. */
export interface PaymentCorrectionDto {
  id: string;
  /** Signed cents added to the collected amount. A reversal stores minus the net at that time. */
  amount: number;
  reason: string;
  byUserId: string;
  at: string;
}

/** One delivered order: GET /admin/payments */
export interface AdminPaymentRowDto {
  orderId: string;
  orderNo: string;
  riderId: string | null;
  riderName: string | null;
  deliveredAt: string;
  expected: number;
  /** The original collection, or null when the rider has not recorded one. */
  collected: number | null;
  corrections: PaymentCorrectionDto[];
  netCollected: number;
  state: ReconciliationState;
}

/** GET /admin/payments. Dates are Asia/Colombo days of delivery, inclusive. */
export const adminPaymentsQuerySchema = z
  .object({
    from: localDateSchema,
    to: localDateSchema,
    riderId: z.string().trim().min(1).max(64).optional(),
    state: z.enum(RECONCILIATION_STATES).optional(),
  })
  .superRefine((val, ctx) => {
    if (!isLocalDate(val.from) || !isLocalDate(val.to)) return;
    if (val.from > val.to) {
      ctx.addIssue({ code: 'custom', path: ['from'], message: '`from` must not be after `to`' });
    } else if (localRangeDays(val.from, val.to) > REPORT_MAX_RANGE_DAYS) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: `Range is limited to ${REPORT_MAX_RANGE_DAYS} days` });
    }
  });
export type AdminPaymentsQuery = z.infer<typeof adminPaymentsQuerySchema>;

const correctionBase = {
  reason: z.string().trim().min(10, 'Give a reason of at least 10 characters').max(500),
  /** The net amount the admin saw. The API answers 409 PAYMENT_STALE if it has changed. */
  expectedNetCollected: z.number().int(),
};

/** POST /admin/payments/:orderId/corrections */
export const createPaymentCorrectionSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('adjust'),
      amount: z.number().int().refine(n => n !== 0, 'Amount must not be zero'),
      ...correctionBase,
    })
    .strict(),
  z.object({ type: z.literal('reverse'), ...correctionBase }).strict(),
]);
export type CreatePaymentCorrectionInput = z.infer<typeof createPaymentCorrectionSchema>;
