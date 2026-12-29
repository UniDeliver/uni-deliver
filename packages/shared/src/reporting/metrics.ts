import { OrderStatus, PaymentStatus } from '../enums';
import { eachLocalDate, localRangeUtc, toLocalHour } from './time';

/**
 * Report metric calculations (SHA-1 report metrics §3–§4).
 *
 * Pure functions over order records, so the same code is used by the API and by tests
 * (worked example in docs/admin/SHA-1-report-metrics.md §5). Money is integer LKR cents.
 */

export const DEFAULT_ON_TIME_TARGET_MINUTES = 45; // decision D4, pending
export const DEFAULT_RIDER_EARNING_PERCENT = 100; // settings.riderEarningPercentOfFee default

/** The fields of an `orders` document (architecture.md §8.4) that reports read. */
export interface ReportOrderRecord {
  id: string;
  orderNo?: string;
  status: OrderStatus | `${OrderStatus}`;
  placedAt: Date;
  deliveredAt?: Date | null;
  riderId?: string | null;
  riderName?: string | null;
  pricing: { itemsSubtotal: number; deliveryFee: number; total: number };
  payment: {
    status: PaymentStatus | `${PaymentStatus}`;
    amountCollected?: number | null;
    collectedAt?: Date | null;
    /** Net of admin corrections (KIR-1). Absent until the payment service exists. */
    correctionsNet?: number | null;
  };
  cancellation?: { byRole: string; at: Date } | null;
  statusHistory?: { status: OrderStatus | `${OrderStatus}`; at: Date }[];
  /** Rider share percentage snapshotted on the order (decision D3). */
  riderEarningPercentOfFee?: number | null;
}

export interface ReportOptions {
  onTimeTargetMinutes?: number;
  defaultRiderEarningPercent?: number;
}

export interface DurationStats {
  count: number;
  median: number | null;
  p90: number | null;
}

export interface RiderReportRow {
  riderId: string;
  riderName: string | null;
  delivered: number;
  medianDeliveryMinutes: number | null;
  onTimeRate: number | null;
  riderShare: number;
}

export interface ReportSummary {
  from: string;
  to: string;
  timezone: string;
  volume: {
    placed: number;
    delivered: number;
    cancelled: number;
    cancelledByRole: Record<string, number>;
    /** 0..1, null when nothing was placed. */
    cancellationRate: number | null;
  };
  money: {
    grossFoodValue: number;
    deliveryFees: number;
    riderShare: number;
    platformFeeIncome: number;
    codCollected: number;
    codOutstanding: number;
    /** Rounded to whole cents; null when nothing was delivered. */
    averageOrderValue: number | null;
  };
  performance: {
    timeToAcceptMinutes: DurationStats;
    deliveryMinutes: DurationStats;
    onTimeTargetMinutes: number;
    onTimeRate: number | null;
    reassignments: number;
  };
  reconciliation: {
    /** Orders both delivered and collected in range. */
    ordersChecked: number;
    expected: number;
    collectedNet: number;
    difference: number;
    mismatchOrderIds: string[];
    ok: boolean;
  };
  riders: RiderReportRow[];
}

export interface LiveSnapshot {
  inProgress: number;
  waitingForRider: number;
  oldestWaitingMinutes: number | null;
}

const IN_PROGRESS: readonly string[] = [
  OrderStatus.PENDING,
  OrderStatus.ACCEPTED,
  OrderStatus.PREPARING,
  OrderStatus.PICKED_UP,
  OrderStatus.OUT_FOR_DELIVERY,
];

const MINUTE_MS = 60_000;

function inRange(at: Date | null | undefined, start: Date, end: Date): at is Date {
  if (!at) return false;
  const t = new Date(at).getTime();
  return t >= start.getTime() && t < end.getTime();
}

function minutesBetween(a: Date, b: Date): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / MINUTE_MS;
}

/** Median: middle value, or the mean of the two middle values for an even count. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Nearest-rank percentile. */
export function percentile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * s.length);
  return s[Math.min(s.length, Math.max(1, rank)) - 1];
}

function durationStats(values: number[]): DurationStats {
  return { count: values.length, median: median(values), p90: percentile(values, 90) };
}

/** Half-up rounding to a whole cent. */
function roundCents(value: number): number {
  return Math.floor(value + 0.5);
}

function riderShareOf(order: ReportOrderRecord, defaultPercent: number): number {
  const pct = order.riderEarningPercentOfFee ?? defaultPercent;
  return roundCents((order.pricing.deliveryFee * pct) / 100);
}

function netCollected(order: ReportOrderRecord): number {
  return (order.payment.amountCollected ?? 0) + (order.payment.correctionsNet ?? 0);
}

function deliveryMinutes(order: ReportOrderRecord): number | null {
  return order.deliveredAt ? minutesBetween(order.placedAt, order.deliveredAt) : null;
}

/** Metrics for local dates `from`..`to` inclusive. Each metric uses the date basis in SHA-1 §2. */
export function computeReportSummary(
  orders: readonly ReportOrderRecord[],
  from: string,
  to: string,
  options: ReportOptions = {},
): ReportSummary {
  const { start, end } = localRangeUtc(from, to);
  const target = options.onTimeTargetMinutes ?? DEFAULT_ON_TIME_TARGET_MINUTES;
  const defaultPct = options.defaultRiderEarningPercent ?? DEFAULT_RIDER_EARNING_PERCENT;

  const placed = orders.filter(o => inRange(o.placedAt, start, end));
  const delivered = orders.filter(
    o => o.status === OrderStatus.DELIVERED && inRange(o.deliveredAt, start, end),
  );
  const cancelled = orders.filter(
    o => o.status === OrderStatus.CANCELLED && inRange(o.cancellation?.at, start, end),
  );

  const cancelledByRole: Record<string, number> = { customer: 0, admin: 0 };
  for (const o of cancelled) {
    const role = o.cancellation?.byRole ?? 'unknown';
    cancelledByRole[role] = (cancelledByRole[role] ?? 0) + 1;
  }

  const grossFoodValue = delivered.reduce((s, o) => s + o.pricing.itemsSubtotal, 0);
  const deliveryFees = delivered.reduce((s, o) => s + o.pricing.deliveryFee, 0);
  const riderShare = delivered.reduce((s, o) => s + riderShareOf(o, defaultPct), 0);

  const collectedInRange = orders.filter(
    o => o.payment.status === PaymentStatus.COLLECTED && inRange(o.payment.collectedAt, start, end),
  );
  const codCollected = collectedInRange.reduce((s, o) => s + netCollected(o), 0);
  const codOutstanding = delivered
    .filter(o => o.payment.status !== PaymentStatus.COLLECTED)
    .reduce((s, o) => s + o.pricing.total, 0);

  const deliveryTimes = delivered.map(deliveryMinutes).filter((m): m is number => m !== null);
  const acceptTimes: number[] = [];
  for (const o of delivered) {
    const accepted = o.statusHistory?.find(h => h.status === OrderStatus.ACCEPTED);
    if (accepted) acceptTimes.push(minutesBetween(o.placedAt, accepted.at));
  }

  let reassignments = 0;
  for (const o of orders) {
    const h = o.statusHistory ?? [];
    for (let i = 1; i < h.length; i++) {
      if (h[i].status === OrderStatus.PENDING && h[i - 1].status === OrderStatus.ACCEPTED && inRange(h[i].at, start, end)) {
        reassignments++;
      }
    }
  }

  // §4: on orders both delivered and collected in range, collected (net) must equal the snapshot total.
  const checked = delivered.filter(o => collectedInRange.includes(o));
  const expected = checked.reduce((s, o) => s + o.pricing.total, 0);
  const checkedNet = checked.reduce((s, o) => s + netCollected(o), 0);
  const mismatchOrderIds = checked.filter(o => netCollected(o) !== o.pricing.total).map(o => o.id);

  const byRider = new Map<string, ReportOrderRecord[]>();
  for (const o of delivered) {
    if (!o.riderId) continue;
    const list = byRider.get(o.riderId) ?? [];
    list.push(o);
    byRider.set(o.riderId, list);
  }
  const riders: RiderReportRow[] = [...byRider.entries()]
    .map(([riderId, list]) => {
      const times = list.map(deliveryMinutes).filter((m): m is number => m !== null);
      return {
        riderId,
        riderName: list.find(o => o.riderName)?.riderName ?? null,
        delivered: list.length,
        medianDeliveryMinutes: median(times),
        onTimeRate: times.length ? times.filter(t => t <= target).length / times.length : null,
        riderShare: list.reduce((s, o) => s + riderShareOf(o, defaultPct), 0),
      };
    })
    .sort((a, b) => b.delivered - a.delivered);

  return {
    from,
    to,
    timezone: 'Asia/Colombo',
    volume: {
      placed: placed.length,
      delivered: delivered.length,
      cancelled: cancelled.length,
      cancelledByRole,
      cancellationRate: placed.length ? cancelled.length / placed.length : null,
    },
    money: {
      grossFoodValue,
      deliveryFees,
      riderShare,
      platformFeeIncome: deliveryFees - riderShare,
      codCollected,
      codOutstanding,
      averageOrderValue: delivered.length ? roundCents((grossFoodValue + deliveryFees) / delivered.length) : null,
    },
    performance: {
      timeToAcceptMinutes: durationStats(acceptTimes),
      deliveryMinutes: durationStats(deliveryTimes),
      onTimeTargetMinutes: target,
      onTimeRate: deliveryTimes.length ? deliveryTimes.filter(t => t <= target).length / deliveryTimes.length : null,
      reassignments,
    },
    reconciliation: {
      ordersChecked: checked.length,
      expected,
      collectedNet: checkedNet,
      difference: checkedNet - expected,
      mismatchOrderIds,
      ok: mismatchOrderIds.length === 0,
    },
    riders,
  };
}

/** One summary per local day, newest first, for the daily breakdown table. */
export function computeDailyBreakdown(
  orders: readonly ReportOrderRecord[],
  from: string,
  to: string,
  options: ReportOptions = {},
): ReportSummary[] {
  return eachLocalDate(from, to)
    .reverse()
    .map(day => computeReportSummary(orders, day, day, options));
}

/** Orders placed in each local hour (index 0–23), added up over the local dates `from`..`to`. */
export function computePlacedByHour(orders: readonly ReportOrderRecord[], from: string, to: string): number[] {
  const { start, end } = localRangeUtc(from, to);
  const hours = new Array<number>(24).fill(0);
  for (const o of orders) {
    if (inRange(o.placedAt, start, end)) hours[toLocalHour(o.placedAt)]++;
  }
  return hours;
}

/** Live counts (not date-range metrics): orders in progress and orders waiting for a rider. */
export function computeLiveSnapshot(orders: readonly ReportOrderRecord[], now: Date = new Date()): LiveSnapshot {
  const active = orders.filter(o => IN_PROGRESS.includes(o.status));
  const waiting = active.filter(o => o.status === OrderStatus.PENDING && !o.riderId);
  const oldest = waiting.reduce<Date | null>(
    (min, o) => (min === null || o.placedAt < min ? o.placedAt : min),
    null,
  );
  return {
    inProgress: active.length,
    waitingForRider: waiting.length,
    oldestWaitingMinutes: oldest ? Math.floor(minutesBetween(oldest, now)) : null,
  };
}
