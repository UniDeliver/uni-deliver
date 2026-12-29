import mongoose from 'mongoose';
import {
  AdminPaymentRowDto,
  AdminPaymentsQuery,
  OrderInvoiceDto,
  PaymentStatus,
  RiderPaymentHistoryQuery,
  RiderPaymentHistoryResponseDto,
  Role,
  localRangeUtc,
  netCollectedCents,
  reconciliationState,
} from '@unideliver/shared';
import { CodPaymentModel } from '../../models/cod-payment.model';
import { OrderModel } from '../../models/order.model';
import { UserModel } from '../../models/user.model';
import { deliveredAtOf } from '../reports/order-record';
import { AppError } from '../../utils/errors';

function isValidObjectId(id: string): boolean {
  return /^[a-f0-9]{24}$/i.test(id) && mongoose.isValidObjectId(id);
}

/**
 * KIR-2 Read-only payment summary service (invoice, rider history, admin reconciliation).
 * Write operations (COD collection & audited corrections) are implemented in KIR-3.
 */
export class PaymentsService {
  /** GET /api/v1/orders/:orderId/invoice */
  static async getOrderInvoice(
    orderId: string,
    actor: { id: string; role: Role },
  ): Promise<OrderInvoiceDto> {
    if (!isValidObjectId(orderId)) {
      throw AppError.validationError('Invalid order ID.');
    }

    const order = await OrderModel.findById(orderId).lean();
    if (!order) {
      throw AppError.notFound('Order not found.');
    }

    const isOwnerCustomer = actor.role === Role.CUSTOMER && String(order.customerId) === actor.id;
    const isAssignedRider =
      actor.role === Role.RIDER && order.riderId !== null && String(order.riderId) === actor.id;
    if (actor.role !== Role.ADMIN && !isOwnerCustomer && !isAssignedRider) {
      throw AppError.forbidden('You are not authorized to view this invoice.');
    }

    const cod = await CodPaymentModel.findOne({ orderId: order._id }).lean();
    const collected = cod ? cod.amountCollected : order.payment.amountCollected;
    const corrections = cod ? cod.corrections : [];
    const net = netCollectedCents(collected, corrections);
    const state = reconciliationState(order.pricing.total, collected, corrections);
    const deliveredAt = deliveredAtOf(order);

    return {
      orderId: String(order._id),
      orderNo: order.orderNo,
      placedAt: order.placedAt.toISOString(),
      deliveredAt: deliveredAt ? deliveredAt.toISOString() : null,
      orderStatus: order.status,
      restaurantName: order.restaurantName,
      deliveryZoneName: order.deliveryAddress.zoneName,
      items: order.items.map(item => ({
        menuItemId: String(item.menuItemId),
        name: item.name,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        subtotal: item.subtotal,
      })),
      pricing: {
        itemsSubtotal: order.pricing.itemsSubtotal,
        deliveryFee: order.pricing.deliveryFee,
        total: order.pricing.total,
      },
      payment: {
        method: order.payment.method,
        status: net > 0 ? PaymentStatus.COLLECTED : PaymentStatus.UNPAID,
        expected: order.pricing.total,
        amountCollected: collected,
        netCollected: net,
        reconciliationState: state,
        collectedAt: (cod?.collectedAt ?? order.payment.collectedAt)?.toISOString() ?? null,
        correctionsCount: corrections.length,
      },
      currency: 'LKR',
    };
  }

  /** GET /api/v1/rider/payments/history */
  static async getRiderHistory(
    query: RiderPaymentHistoryQuery,
    actor: { id: string; role: Role },
  ): Promise<RiderPaymentHistoryResponseDto> {
    const targetRiderId = actor.role === Role.ADMIN && query.riderId ? query.riderId : actor.id;
    const filter: Record<string, unknown> = {
      riderId: new mongoose.Types.ObjectId(targetRiderId),
    };

    if (query.from && query.to) {
      const { start, end } = localRangeUtc(query.from, query.to);
      filter.collectedAt = { $gte: start, $lt: end };
    }

    const skip = (query.page - 1) * query.limit;
    const [allRows, pagedRows] = await Promise.all([
      CodPaymentModel.find(filter).lean(),
      CodPaymentModel.find(filter).sort({ collectedAt: -1 }).skip(skip).limit(query.limit).lean(),
    ]);

    const orderIds = pagedRows.map(row => row.orderId);
    const orders = await OrderModel.find({ _id: { $in: orderIds } }).lean();
    const orderById = new Map(orders.map(order => [String(order._id), order]));

    const summary = allRows.reduce(
      (acc, row) => ({
        deliveriesCount: acc.deliveriesCount + 1,
        grossCashCollected: acc.grossCashCollected + row.netCollected,
        foodCashSubtotal: acc.foodCashSubtotal + row.itemsSubtotalSnapshot,
        deliveryFeeTotal: acc.deliveryFeeTotal + row.deliveryFeeSnapshot,
        riderEarningsTotal: acc.riderEarningsTotal + row.riderEarning,
        currency: 'LKR' as const,
      }),
      {
        deliveriesCount: 0,
        grossCashCollected: 0,
        foodCashSubtotal: 0,
        deliveryFeeTotal: 0,
        riderEarningsTotal: 0,
        currency: 'LKR' as const,
      },
    );

    const items = pagedRows.map(row => {
      const order = orderById.get(String(row.orderId));
      const deliveredAt = order ? deliveredAtOf(order) : null;
      return {
        orderId: String(row.orderId),
        orderNo: row.orderNo,
        restaurantName: order?.restaurantName ?? '',
        zoneName: order?.deliveryAddress.zoneName ?? '',
        deliveredAt: deliveredAt ? deliveredAt.toISOString() : null,
        collectedAt: row.collectedAt.toISOString(),
        itemsSubtotal: row.itemsSubtotalSnapshot,
        deliveryFee: row.deliveryFeeSnapshot,
        expectedTotal: row.expected,
        netCollected: row.netCollected,
        riderEarning: row.riderEarning,
        reconciliationState: reconciliationState(row.expected, row.amountCollected, row.corrections),
      };
    });

    return {
      summary,
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: allRows.length,
      },
    };
  }

  /** GET /api/v1/admin/payments */
  static async listAdminReconciliation(
    query: AdminPaymentsQuery,
  ): Promise<{ items: AdminPaymentRowDto[] }> {
    const { start, end } = localRangeUtc(query.from, query.to);
    const orderFilter: Record<string, unknown> = { status: 'delivered' };
    if (query.riderId) {
      if (!isValidObjectId(query.riderId)) {
        return { items: [] };
      }
      orderFilter.riderId = new mongoose.Types.ObjectId(query.riderId);
    }

    const orders = await OrderModel.find(orderFilter).lean();
    const inRange = orders
      .map(order => ({ order, deliveredAt: deliveredAtOf(order) }))
      .filter((entry): entry is { order: typeof orders[number]; deliveredAt: Date } =>
        entry.deliveredAt !== null && entry.deliveredAt >= start && entry.deliveredAt < end,
      );

    const orderIds = inRange.map(entry => entry.order._id);
    const riderIds = [...new Set(inRange.map(entry => entry.order.riderId).filter(Boolean).map(String))];

    const [payments, riders] = await Promise.all([
      CodPaymentModel.find({ orderId: { $in: orderIds } }).lean(),
      riderIds.length > 0
        ? UserModel.find({ _id: { $in: riderIds } }).select('name').lean()
        : Promise.resolve([]),
    ]);

    const paymentByOrderId = new Map(payments.map(p => [String(p.orderId), p]));
    const riderNameById = new Map(riders.map(r => [String(r._id), r.name ?? null]));

    const rows: AdminPaymentRowDto[] = inRange
      .map(({ order, deliveredAt }) => {
        const cod = paymentByOrderId.get(String(order._id));
        const collected = cod ? cod.amountCollected : order.payment.amountCollected;
        const corrections = cod
          ? cod.corrections.map(c => ({
              id: String(c._id),
              amount: c.amount,
              reason: c.reason,
              byUserId: String(c.byUserId),
              at: c.at.toISOString(),
            }))
          : [];
        const netCollected = netCollectedCents(collected, corrections);
        const state = reconciliationState(order.pricing.total, collected, corrections);
        const riderId = order.riderId ? String(order.riderId) : null;

        return {
          orderId: String(order._id),
          orderNo: order.orderNo,
          riderId,
          riderName: riderId ? (riderNameById.get(riderId) ?? null) : null,
          deliveredAt: deliveredAt.toISOString(),
          expected: order.pricing.total,
          collected,
          corrections,
          netCollected,
          state,
        };
      })
      .filter(row => !query.state || row.state === query.state)
      .sort((a, b) => b.deliveredAt.localeCompare(a.deliveredAt));

    return { items: rows };
  }
}
