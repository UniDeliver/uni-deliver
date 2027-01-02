import { z } from 'zod';
import { AccountStatus, OrderStatus, PaymentStatus, Role } from '../enums';
import { REPORT_MAX_RANGE_DAYS, isLocalDate, localRangeDays } from '../reporting/time';
import type { LiveSnapshot, ReportSummary } from '../reporting/metrics';
import type { PaymentCorrectionDto } from './payment.schema';
import type { RiderProfile } from '../types/auth.types';

/**
 * Admin read contracts for SHA-2 (spec: docs/admin/SHA-1-operations-and-reconciliation.md,
 * docs/admin/SHA-1-report-metrics.md).
 *
 * The order endpoints are owned by Uthkarsha (UTH-1/UTH-3); these types are what the admin
 * website needs from them and must be agreed before they are implemented.
 */

export const localDateSchema = z.string().refine(isLocalDate, 'Use a real date as YYYY-MM-DD');

/** Accepts `a,b` or repeated values and returns an array of enum members. */
export function csvEnum<const T extends readonly [string, ...string[]]>(values: T) {
  return z.preprocess(
    v => (typeof v === 'string' ? v.split(',').map(s => s.trim()).filter(Boolean) : v),
    z.array(z.enum(values)).min(1),
  );
}

const reportRangeFields = { from: localDateSchema, to: localDateSchema };

function checkReportRange(val: { from: string; to: string }, ctx: z.RefinementCtx): void {
  // zod still runs object refinements after a field fails; skip until both dates are valid.
  if (!isLocalDate(val.from) || !isLocalDate(val.to)) return;
  if (val.from > val.to) {
    ctx.addIssue({ code: 'custom', path: ['from'], message: '`from` must not be after `to`' });
  } else if (localRangeDays(val.from, val.to) > REPORT_MAX_RANGE_DAYS) {
    ctx.addIssue({ code: 'custom', path: ['to'], message: `Range is limited to ${REPORT_MAX_RANGE_DAYS} days` });
  }
}

/** GET /admin/reports/summary */
export const reportRangeQuerySchema = z.object(reportRangeFields).superRefine(checkReportRange);
export type ReportRangeQuery = z.infer<typeof reportRangeQuerySchema>;

/** GET /admin/reports/export: one report table as a CSV file. */
export const REPORT_EXPORT_TABLES = ['daily', 'riders'] as const;
export type ReportExportTable = (typeof REPORT_EXPORT_TABLES)[number];
export const reportExportQuerySchema = z
  .object({ ...reportRangeFields, table: z.enum(REPORT_EXPORT_TABLES).default('daily') })
  .superRefine(checkReportRange);
export type ReportExportQuery = z.infer<typeof reportExportQuerySchema>;

export interface ReportSummaryResponse {
  summary: ReportSummary;
  daily: ReportSummary[];
  /** Orders placed in each local hour, index 0–23, over the whole range. */
  placedByHour: number[];
  live: LiveSnapshot;
  generatedAt: string;
}

const ORDER_STATUS_VALUES = Object.values(OrderStatus) as [OrderStatus, ...OrderStatus[]];
const PAYMENT_STATUS_VALUES = Object.values(PaymentStatus) as [PaymentStatus, ...PaymentStatus[]];
const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

/** GET /admin/orders (owner: Uthkarsha) */
export const adminOrderListQuerySchema = z
  .object({
    status: csvEnum(ORDER_STATUS_VALUES).optional(),
    payment: z.enum(PAYMENT_STATUS_VALUES).optional(),
    riderId: objectIdSchema.optional(),
    restaurantId: objectIdSchema.optional(),
    zoneId: z.string().trim().max(64).optional(),
    q: z.string().trim().max(32).optional(),
    from: localDateSchema.optional(),
    to: localDateSchema.optional(),
    sort: z.enum(['placedAt', '-placedAt']).default('-placedAt'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine((val, ctx) => {
    if (val.from && val.to && val.from > val.to) {
      ctx.addIssue({ code: 'custom', path: ['from'], message: '`from` must not be after `to`' });
    }
  });
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

/** GET /admin/riders; `available` is a query-string boolean. */
export const adminRiderListQuerySchema = z
  .object({
    available: z.enum(['true', 'false']).transform(value => value === 'true').optional(),
  })
  .strict();
export type AdminRiderListQuery = z.infer<typeof adminRiderListQuerySchema>;

/** GET /admin/riders/:id */
export const adminRiderParamsSchema = z.object({
  id: objectIdSchema,
}).strict();
export type AdminRiderParams = z.infer<typeof adminRiderParamsSchema>;

const assignmentStatusSchema = z.enum([OrderStatus.ACCEPTED, OrderStatus.PREPARING]);

/** PATCH /admin/orders/:id/assign; reassignment has stale-rider protection. */
export const adminAssignOrderSchema = z.discriminatedUnion('expectedStatus', [
  z
    .object({
      riderId: objectIdSchema,
      expectedStatus: z.literal(OrderStatus.PENDING),
    })
    .strict(),
  z
    .object({
      riderId: objectIdSchema,
      expectedStatus: assignmentStatusSchema,
      expectedRiderId: objectIdSchema,
      reason: z.string().trim().min(3).max(240),
    })
    .strict(),
]);
export type AdminAssignOrderInput = z.infer<typeof adminAssignOrderSchema>;

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
}

export interface AdminRiderDto {
  id: string;
  name: string;
  activeDeliveries: number;
}

export interface AdminRiderDetailsDto {
  id: string;
  role: Role.RIDER;
  status: AccountStatus;
  name: string;
  phone: string;
  email: string | null;
  rider: RiderProfile | null;
  createdAt: string;
  updatedAt: string;
}

/** One row of the admin order list. Money in LKR cents, instants as ISO strings. */
export interface AdminOrderRowDto {
  id: string;
  orderNo: string;
  placedAt: string;
  status: OrderStatus;
  restaurantName: string;
  zoneName: string;
  customerName: string;
  total: number;
  paymentStatus: PaymentStatus;
  riderId: string | null;
  riderName: string | null;
  /** When the order entered its current status (from statusHistory). */
  statusSince: string;
  cancelledByRole?: 'customer' | 'admin' | null;
}

export interface AdminOrderDetailDto extends AdminOrderRowDto {
  items: { name: string; unitPrice: number; quantity: number; subtotal: number }[];
  pricing: { itemsSubtotal: number; deliveryFee: number; total: number };
  deliveryAddress: { label: string; zoneName: string; addressLine1: string; landmark?: string; instructions?: string };
  customerPhoneMasked: string;
  riderPhoneMasked: string | null;
  statusHistory: { status: OrderStatus; at: string; byRole: string; note?: string }[];
  payment: {
    status: PaymentStatus;
    expected: number;
    /** After corrections. */
    amountCollected: number | null;
    collectedAt: string | null;
    /** What the rider recorded, before corrections. */
    originalCollected: number | null;
    corrections: PaymentCorrectionDto[];
  };
  cancellation: { byRole: string; reason?: string; at: string } | null;
  feedbackTicketNos: string[];
}

/**
 * One choice in the admin rider picker: GET /admin/riders?available=true (owner: Subasinghe).
 */
export interface AdminAvailableRiderDto {
  id: string;
  name: string;
  /** Orders the rider is currently carrying or has accepted. */
  activeDeliveries: number;
}

/** Length limits for the reason an admin gives (same maximum as an order status note). */
export const ADMIN_REASON_MIN = 3;
export const ADMIN_REASON_MAX = 240;

/** Stuck-order thresholds in minutes (SHA-1 operations §1.1; proposals until settings exist). */
export const STUCK_ORDER_THRESHOLDS: Partial<Record<OrderStatus, { warn: number; alert: number }>> = {
  [OrderStatus.PENDING]: { warn: 5, alert: 10 },
  [OrderStatus.ACCEPTED]: { warn: 20, alert: 30 },
  [OrderStatus.PREPARING]: { warn: 20, alert: 30 },
  [OrderStatus.PICKED_UP]: { warn: 20, alert: 35 },
  [OrderStatus.OUT_FOR_DELIVERY]: { warn: 20, alert: 35 },
};

export type StuckLevel = 'ok' | 'warn' | 'alert';

export function stuckLevel(status: OrderStatus, minutesInStatus: number, hasRider: boolean): StuckLevel {
  if (status === OrderStatus.PENDING && hasRider) return 'ok';
  const t = STUCK_ORDER_THRESHOLDS[status];
  if (!t) return 'ok';
  if (minutesInStatus >= t.alert) return 'alert';
  if (minutesInStatus >= t.warn) return 'warn';
  return 'ok';
}
