import { AdminOrderDetailDto, AdminOrderRowDto, OrderStatus, PaymentStatus } from '@unideliver/shared';

/**
 * Maps a stored order (UTH-2 `OrderModel`, read with `.lean()`) to the admin DTOs in
 * @unideliver/shared (admin.schema.ts). Money stays in LKR cents; instants become ISO strings.
 */
type LeanOrder = Record<string, any>;

export interface PersonInfo {
  name: string | null;
  phone: string | null;
}

const iso = (d: Date | string | null | undefined): string | null =>
  d ? new Date(d).toISOString() : null;

/** "+94770001234" → "+9477*****34". Admin screens never show a full phone number. */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  if (phone.length <= 7) return `${phone.slice(0, 2)}${'*'.repeat(Math.max(phone.length - 2, 0))}`;
  return `${phone.slice(0, 5)}${'*'.repeat(phone.length - 7)}${phone.slice(-2)}`;
}

/** When the order entered its current status: the latest history entry for that status. */
export function statusSinceOf(order: LeanOrder): string {
  let latest: Date | null = null;
  for (const h of (order.statusHistory ?? []) as LeanOrder[]) {
    if (h.status !== order.status || !h.at) continue;
    const at = new Date(h.at);
    if (!latest || at > latest) latest = at;
  }
  return (latest ?? new Date(order.placedAt)).toISOString();
}

export function toAdminOrderRow(
  o: LeanOrder,
  people: Map<string, PersonInfo>,
): AdminOrderRowDto {
  const riderId = o.riderId ? String(o.riderId) : null;
  const byRole = o.cancellation?.byRole;
  return {
    id: String(o._id),
    orderNo: o.orderNo,
    placedAt: iso(o.placedAt)!,
    status: o.status as OrderStatus,
    restaurantName: o.restaurantName ?? '',
    zoneName: o.deliveryAddress?.zoneName ?? '',
    customerName: people.get(String(o.customerId))?.name ?? 'Customer',
    total: o.pricing?.total ?? 0,
    paymentStatus: (o.payment?.status ?? PaymentStatus.UNPAID) as PaymentStatus,
    riderId,
    riderName: riderId ? people.get(riderId)?.name ?? null : null,
    statusSince: statusSinceOf(o),
    cancelledByRole: byRole === 'customer' || byRole === 'admin' ? byRole : null,
  };
}

export function toAdminOrderDetail(
  o: LeanOrder,
  people: Map<string, PersonInfo>,
  feedbackTicketNos: string[],
  /** The order's COD payment (KIR-3), when cash has been recorded. */
  codPayment: LeanOrder | null,
): AdminOrderDetailDto {
  const row = toAdminOrderRow(o, people);
  return {
    ...row,
    items: (o.items ?? []).map((i: LeanOrder) => ({
      name: i.name,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      subtotal: i.subtotal,
    })),
    pricing: {
      itemsSubtotal: o.pricing?.itemsSubtotal ?? 0,
      deliveryFee: o.pricing?.deliveryFee ?? 0,
      total: o.pricing?.total ?? 0,
    },
    deliveryAddress: {
      label: o.deliveryAddress?.label ?? '',
      zoneName: o.deliveryAddress?.zoneName ?? '',
      addressLine1: o.deliveryAddress?.addressLine1 ?? '',
      landmark: o.deliveryAddress?.landmark,
      instructions: o.deliveryAddress?.instructions,
    },
    customerPhoneMasked: maskPhone(people.get(String(o.customerId))?.phone),
    riderPhoneMasked: row.riderId ? maskPhone(people.get(row.riderId)?.phone) || null : null,
    statusHistory: (o.statusHistory ?? []).map((h: LeanOrder) => ({
      status: h.status,
      at: iso(h.at)!,
      byRole: h.byRole,
      ...(h.note ? { note: h.note } : {}),
    })),
    payment: {
      status: (o.payment?.status ?? PaymentStatus.UNPAID) as PaymentStatus,
      expected: o.payment?.expected ?? o.pricing?.total ?? 0,
      amountCollected: o.payment?.amountCollected ?? null,
      collectedAt: iso(o.payment?.collectedAt),
      originalCollected: codPayment?.amountCollected ?? o.payment?.amountCollected ?? null,
      corrections: (codPayment?.corrections ?? []).map((c: LeanOrder) => ({
        id: String(c._id),
        amount: c.amount,
        reason: c.reason,
        byUserId: String(c.byUserId),
        at: iso(c.at)!,
      })),
    },
    cancellation: o.cancellation
      ? {
          byRole: o.cancellation.byRole,
          ...(o.cancellation.reason ? { reason: o.cancellation.reason } : {}),
          at: iso(o.cancellation.at)!,
        }
      : null,
    feedbackTicketNos,
  };
}
