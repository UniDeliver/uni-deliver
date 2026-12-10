import mongoose from 'mongoose';
import {
  OrderStatus,
  ReportOrderRecord,
  ReportSummaryResponse,
  computeDailyBreakdown,
  computeLiveSnapshot,
  computeReportSummary,
  localRangeUtc,
} from '@unideliver/shared';
import { UserModel } from '../../models/user.model';

/**
 * Admin reports (SHA-2). Metric meaning: docs/admin/SHA-1-report-metrics.md.
 *
 * Orders are read from the `orders` collection in the shape of architecture.md §8.4. The Order
 * model belongs to Uthkarsha (UTH-2); until orders are written every metric is 0, which is the
 * correct answer for an empty period. Money is summed on the server, never in the browser.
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
  deliveredAt: 1,
  riderId: 1,
  pricing: 1,
  payment: 1,
  cancellation: 1,
  statusHistory: 1,
  riderEarningPercentOfFee: 1,
} as const;

type RawOrder = Record<string, any>;

function toRecord(o: RawOrder, riderNames: Map<string, string>): ReportOrderRecord {
  const riderId = o.riderId ? String(o.riderId) : null;
  return {
    id: String(o._id),
    orderNo: o.orderNo,
    status: o.status,
    placedAt: o.placedAt,
    deliveredAt: o.deliveredAt ?? null,
    riderId,
    riderName: riderId ? riderNames.get(riderId) ?? null : null,
    pricing: {
      itemsSubtotal: o.pricing?.itemsSubtotal ?? 0,
      deliveryFee: o.pricing?.deliveryFee ?? 0,
      total: o.pricing?.total ?? 0,
    },
    payment: {
      status: o.payment?.status ?? 'unpaid',
      amountCollected: o.payment?.amountCollected ?? null,
      collectedAt: o.payment?.collectedAt ?? null,
      correctionsNet: o.payment?.correctionsNet ?? null,
    },
    cancellation: o.cancellation ?? null,
    statusHistory: (o.statusHistory ?? []).map((h: RawOrder) => ({ status: h.status, at: h.at })),
    riderEarningPercentOfFee: o.riderEarningPercentOfFee ?? null,
  };
}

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
    const orders = mongoose.connection.collection('orders');

    // Every order that touches the range on any metric's date basis, plus live ones.
    const [inRange, active] = await Promise.all([
      orders
        .find(
          {
            $or: [
              { placedAt: window },
              { deliveredAt: window },
              { 'cancellation.at': window },
              { 'payment.collectedAt': window },
              { 'statusHistory.at': window },
            ],
          },
          { projection: PROJECTION },
        )
        .toArray(),
      orders.find({ status: { $in: ACTIVE_STATUSES } }, { projection: PROJECTION }).toArray(),
    ]);

    const names = await riderNamesFor([...inRange, ...active]);
    const records = inRange.map(o => toRecord(o, names));

    return {
      summary: computeReportSummary(records, from, to),
      daily: computeDailyBreakdown(records, from, to),
      live: computeLiveSnapshot(active.map(o => toRecord(o, names))),
      generatedAt: new Date().toISOString(),
    };
  }
}
