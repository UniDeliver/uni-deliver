import { OrderStatus, ReportOrderRecord } from '@unideliver/shared';

/**
 * Maps a stored order (UTH-2 `OrderModel`, read with `.lean()`) into the record the shared
 * report metrics use.
 *
 * The order model keeps no `deliveredAt` field: the delivery time is the latest `delivered`
 * entry in `statusHistory`. `payment.correctionsNet` and `riderEarningPercentOfFee` do not exist
 * yet (KIR-1/KIR-3); they are read when present so reports pick them up without a change here.
 */
type LeanOrder = Record<string, any>;

export function deliveredAtOf(order: LeanOrder): Date | null {
  if (order.deliveredAt) return new Date(order.deliveredAt);
  const history: LeanOrder[] = order.statusHistory ?? [];
  let latest: Date | null = null;
  for (const h of history) {
    if (h.status !== OrderStatus.DELIVERED || !h.at) continue;
    const at = new Date(h.at);
    if (!latest || at > latest) latest = at;
  }
  return latest;
}

export function toReportRecord(o: LeanOrder, riderNames: Map<string, string>): ReportOrderRecord {
  const riderId = o.riderId ? String(o.riderId) : null;
  return {
    id: String(o._id),
    orderNo: o.orderNo,
    status: o.status,
    placedAt: o.placedAt,
    deliveredAt: o.status === OrderStatus.DELIVERED ? deliveredAtOf(o) : null,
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
    statusHistory: (o.statusHistory ?? []).map((h: LeanOrder) => ({ status: h.status, at: h.at })),
    riderEarningPercentOfFee: o.riderEarningPercentOfFee ?? null,
  };
}
