import {
  OrderStatus,
  ReportSummaryResponse,
  computeDailyBreakdown,
  computeLiveSnapshot,
  computePlacedByHour,
  computeReportSummary,
  localRangeUtc,
} from '@unideliver/shared';
import { AuditLogModel } from '../../models/audit-log.model';
import { OrderModel } from '../../models/order.model';
import { UserModel } from '../../models/user.model';
import { toReportRecord } from './order-record';

/**
 * Admin reports (SHA-2). Metric meaning: docs/admin/SHA-1-report-metrics.md.
 *
 * Orders are read through Uthkarsha's `OrderModel` (UTH-2) and mapped by `toReportRecord`.
 * An empty period gives 0 on every metric. Money is summed on the server, never in the browser.
 */

const ACTIVE_STATUSES = [
  OrderStatus.PENDING,
  OrderStatus.ACCEPTED,
  OrderStatus.PREPARING,
  OrderStatus.PICKED_UP,
  OrderStatus.OUT_FOR_DELIVERY,
];

const PROJECTION = {
  orderNo: 1,
  status: 1,
  placedAt: 1,
  riderId: 1,
  pricing: 1,
  payment: 1,
  cancellation: 1,
  statusHistory: 1,
  riderEarningPercentOfFee: 1,
} as const;

type RawOrder = Record<string, any>;

async function riderNamesFor(orders: RawOrder[]): Promise<Map<string, string>> {
  const ids = [...new Set(orders.map(o => o.riderId).filter(Boolean).map(String))];
  if (ids.length === 0) return new Map();
  const riders = await UserModel.find({ _id: { $in: ids } }).select('name').lean();
  return new Map(riders.map(r => [String(r._id), r.name]));
}

export class ReportsService {
  /** GET /admin/reports/summary?from=&to= */
  static async summary(from: string, to: string): Promise<ReportSummaryResponse> {
    const { start, end } = localRangeUtc(from, to);
    const window = { $gte: start, $lt: end };

    // Every order that touches the range on any metric's date basis, plus live ones.
    const [inRange, active, reassigned] = await Promise.all([
      OrderModel.find({
        $or: [
          { placedAt: window },
          { 'cancellation.at': window },
          { 'payment.collectedAt': window },
          // Delivery time lives in statusHistory, so this also covers deliveries.
          { 'statusHistory.at': window },
        ],
      })
        .select(PROJECTION)
        .lean<RawOrder[]>(),
      OrderModel.find({ status: { $in: ACTIVE_STATUSES } })
        .select(PROJECTION)
        .lean<RawOrder[]>(),
      // Reassigning changes only the order's rider, so the audit log is the record of when it happened.
      AuditLogModel.find({ entity: 'order', action: 'order.reassign', at: window }).select('at').lean(),
    ]);

    const names = await riderNamesFor([...inRange, ...active]);
    const records = inRange.map(o => toReportRecord(o, names));
    const options = { reassignedAt: reassigned.map(a => a.at) };

    return {
      summary: computeReportSummary(records, from, to, options),
      daily: computeDailyBreakdown(records, from, to, options),
      placedByHour: computePlacedByHour(records, from, to),
      live: computeLiveSnapshot(active.map(o => toReportRecord(o, names))),
      generatedAt: new Date().toISOString(),
    };
  }
}
