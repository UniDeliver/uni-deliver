import { z } from 'zod';
import { OrderStatus, PaymentMethod, PaymentStatus, Role } from '../enums';
import {
  correctionAmountCents,
  netCollectedCents,
  reconciliationState,
} from '../reporting/reconciliation';
import { localRangeDays, isLocalDate, REPORT_MAX_RANGE_DAYS } from '../reporting/time';
import { localDateSchema } from './admin.schema';
import type { OrderItemSnapshotDto, OrderPricingSnapshotDto } from '../types/order.types';

/**
 * COD collection, invoice summary, rider payment history and audited reconciliation contract
 * (docs/payments/KIR-1-cod-and-corrections-contract.md and
 * docs/admin/SHA-1-operations-and-reconciliation.md §3).
 *
 * CONFIRMED in KIR-1 (owner: R. Kirisshoban). Money is integer LKR cents.
 */

const objectIdRegex = /^[a-fA-F0-9]{24}$/;
const objectIdSchema = z.string().regex(objectIdRegex, 'Must be a valid 24-character hex ObjectId');

export const RECONCILIATION_STATES = ['ok', 'mismatch', 'unpaid', 'corrected'] as const;
export type ReconciliationState = (typeof RECONCILIATION_STATES)[number];

export const PAYMENT_ERROR_CODES = {
  PAYMENT_AMOUNT_MISMATCH: 'PAYMENT_AMOUNT_MISMATCH',
  PAYMENT_ALREADY_COLLECTED: 'PAYMENT_ALREADY_COLLECTED',
  PAYMENT_NOT_COLLECTED: 'PAYMENT_NOT_COLLECTED',
  PAYMENT_STALE: 'PAYMENT_STALE',
  PAYMENT_ALREADY_REVERSED: 'PAYMENT_ALREADY_REVERSED',
  INVALID_CORRECTION_AMOUNT: 'INVALID_CORRECTION_AMOUNT',
  ORDER_NOT_ELIGIBLE_FOR_COD: 'ORDER_NOT_ELIGIBLE_FOR_COD',
} as const;

export type PaymentErrorCode = (typeof PAYMENT_ERROR_CODES)[keyof typeof PAYMENT_ERROR_CODES];

export const COD_ELIGIBLE_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERED,
];

/** A correction is a new record. The original collection is never edited or deleted. */
export interface PaymentCorrectionDto {
  id: string;
  /** Signed cents added to the collected amount. A reversal stores minus the net at that time. */
  amount: number;
  reason: string;
  byUserId: string;
  at: string;
}

/** Authoritative COD payment record returned by POST /api/v1/rider/orders/:orderId/collect-payment. */
export interface CodPaymentRecordDto {
  id: string;
  orderId: string;
  orderNo: string;
  riderId: string;
  collectionId: string;
  method: PaymentMethod;
  expected: number;
  itemsSubtotal: number;
  deliveryFee: number;
  riderEarning: number;
  amountCollected: number;
  netCollected: number;
  reconciliationState: ReconciliationState;
  collectedAt: string;
  collectedByUserId: string;
  collectedByRole: Role.RIDER | Role.ADMIN;
  note?: string;
}

/** Frozen invoice summary returned by GET /api/v1/orders/:orderId/invoice. */
export interface OrderInvoiceDto {
  orderId: string;
  orderNo: string;
  placedAt: string;
  deliveredAt: string | null;
  orderStatus: OrderStatus;
  restaurantName: string;
  deliveryZoneName: string;
  items: OrderItemSnapshotDto[];
  pricing: OrderPricingSnapshotDto;
  payment: {
    method: PaymentMethod;
    status: PaymentStatus;
    expected: number;
    amountCollected: number | null;
    netCollected: number;
    reconciliationState: ReconciliationState;
    collectedAt: string | null;
    correctionsCount: number;
  };
  currency: 'LKR';
}

/** One delivery row in GET /api/v1/rider/payments/history. */
export interface RiderPaymentHistoryItemDto {
  orderId: string;
  orderNo: string;
  restaurantName: string;
  zoneName: string;
  deliveredAt: string | null;
  collectedAt: string | null;
  itemsSubtotal: number;
  deliveryFee: number;
  expectedTotal: number;
  netCollected: number;
  riderEarning: number;
  reconciliationState: ReconciliationState;
}

/** Summary separating gross COD cash collected from rider earnings (delivery fee share only). */
export interface RiderPaymentHistorySummaryDto {
  deliveriesCount: number;
  grossCashCollected: number;
  foodCashSubtotal: number;
  deliveryFeeTotal: number;
  riderEarningsTotal: number;
  currency: 'LKR';
}

export interface RiderPaymentHistoryResponseDto {
  summary: RiderPaymentHistorySummaryDto;
  items: RiderPaymentHistoryItemDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
  };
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

/** POST /api/v1/rider/orders/:orderId/collect-payment */
export const collectCodPaymentSchema = z
  .object({
    amountCollected: z.number().int().nonnegative().safe(),
    collectionId: z
      .string()
      .trim()
      .min(8, 'collectionId must be at least 8 characters')
      .max(128, 'collectionId must not exceed 128 characters'),
    note: z.string().trim().min(1).max(240).optional(),
  })
  .strict();

export type CollectCodPaymentInput = z.infer<typeof collectCodPaymentSchema>;

/** GET /api/v1/rider/payments/history */
export const riderPaymentHistoryQuerySchema = z
  .object({
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
    riderId: objectIdSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine((val, ctx) => {
    if ((val.from && !val.to) || (!val.from && val.to)) {
      ctx.addIssue({
        code: 'custom',
        path: [val.from ? 'to' : 'from'],
        message: 'Both `from` and `to` must be provided together',
      });
      return;
    }
    if (!val.from || !val.to) return;
    if (!isLocalDate(val.from) || !isLocalDate(val.to)) return;
    if (val.from > val.to) {
      ctx.addIssue({ code: 'custom', path: ['from'], message: '`from` must not be after `to`' });
    } else if (localRangeDays(val.from, val.to) > REPORT_MAX_RANGE_DAYS) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: `Range is limited to ${REPORT_MAX_RANGE_DAYS} days` });
    }
  });

export type RiderPaymentHistoryQuery = z.infer<typeof riderPaymentHistoryQuerySchema>;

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

export type CodCollectionDecision =
  | { ok: true; idempotentReplay: boolean }
  | {
      ok: false;
      code: PaymentErrorCode;
      httpStatus: 409 | 422;
      message: string;
      details?: Record<string, unknown>;
    };

/**
 * Pure contract evaluation for rider/admin COD collection.
 * Enforces eligible status, exact frozen total, idempotent retry, and duplicate-collection protection.
 */
export function validateCodCollection(params: {
  orderStatus: OrderStatus;
  expected: number;
  existingCollection: { collectionId: string; amountCollected: number } | null;
  input: CollectCodPaymentInput;
}): CodCollectionDecision {
  const { orderStatus, expected, existingCollection, input } = params;

  if (existingCollection) {
    if (
      existingCollection.collectionId === input.collectionId
      && existingCollection.amountCollected === input.amountCollected
    ) {
      return { ok: true, idempotentReplay: true };
    }
    return {
      ok: false,
      code: PAYMENT_ERROR_CODES.PAYMENT_ALREADY_COLLECTED,
      httpStatus: 409,
      message: 'COD payment has already been recorded for this order.',
    };
  }

  if (!COD_ELIGIBLE_ORDER_STATUSES.includes(orderStatus)) {
    return {
      ok: false,
      code: PAYMENT_ERROR_CODES.ORDER_NOT_ELIGIBLE_FOR_COD,
      httpStatus: 409,
      message: `Order in status '${orderStatus}' is not eligible for COD collection.`,
    };
  }

  if (input.amountCollected !== expected) {
    return {
      ok: false,
      code: PAYMENT_ERROR_CODES.PAYMENT_AMOUNT_MISMATCH,
      httpStatus: 422,
      message: 'Collected COD amount must exactly match the frozen order total.',
      details: {
        expected,
        amountCollected: input.amountCollected,
      },
    };
  }

  return { ok: true, idempotentReplay: false };
}

export type PaymentCorrectionDecision =
  | {
      ok: true;
      delta: number;
      previousNetCollected: number;
      nextNetCollected: number;
      previousState: ReconciliationState;
      nextState: ReconciliationState;
    }
  | {
      ok: false;
      code: PaymentErrorCode;
      httpStatus: 409 | 422;
      message: string;
      details?: Record<string, unknown>;
    };

/**
 * Pure contract evaluation for privileged append-only payment corrections and reversals.
 */
export function validatePaymentCorrection(params: {
  expected: number;
  collected: number | null;
  corrections: readonly { amount: number }[];
  input: CreatePaymentCorrectionInput;
}): PaymentCorrectionDecision {
  const { expected, collected, corrections, input } = params;

  if (collected === null) {
    return {
      ok: false,
      code: PAYMENT_ERROR_CODES.PAYMENT_NOT_COLLECTED,
      httpStatus: 409,
      message: 'Only an order with a recorded COD collection can be corrected.',
    };
  }

  const previousNetCollected = netCollectedCents(collected, corrections);
  if (input.expectedNetCollected !== previousNetCollected) {
    return {
      ok: false,
      code: PAYMENT_ERROR_CODES.PAYMENT_STALE,
      httpStatus: 409,
      message: 'Payment totals changed since you loaded this screen. Refresh and try again.',
      details: {
        expectedNetCollected: input.expectedNetCollected,
        actualNetCollected: previousNetCollected,
      },
    };
  }

  if (input.type === 'reverse' && previousNetCollected === 0) {
    return {
      ok: false,
      code: PAYMENT_ERROR_CODES.PAYMENT_ALREADY_REVERSED,
      httpStatus: 409,
      message: 'This payment has already been reversed to zero.',
    };
  }

  const delta = correctionAmountCents(previousNetCollected, input);
  const nextNetCollected = previousNetCollected + delta;
  if (!Number.isSafeInteger(nextNetCollected) || nextNetCollected < 0) {
    return {
      ok: false,
      code: PAYMENT_ERROR_CODES.INVALID_CORRECTION_AMOUNT,
      httpStatus: 422,
      message: 'Correction would make net collected amount negative or out of bounds.',
      details: {
        previousNetCollected,
        delta,
        nextNetCollected,
      },
    };
  }

  const previousState = reconciliationState(expected, collected, corrections);
  const nextState = reconciliationState(expected, collected, [...corrections, { amount: delta }]);

  return {
    ok: true,
    delta,
    previousNetCollected,
    nextNetCollected,
    previousState,
    nextState,
  };
}
