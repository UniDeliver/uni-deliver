import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import {
  AdminPaymentRowDto,
  AdminPaymentsQuery,
  COD_ELIGIBLE_ORDER_STATUSES,
  CodPaymentRecordDto,
  CollectCodPaymentInput,
  CreatePaymentCorrectionInput,
  OrderInvoiceDto,
  PAYMENT_ERROR_CODES,
  PaymentMethod,
  PaymentStatus,
  RiderPaymentHistoryQuery,
  RiderPaymentHistoryResponseDto,
  Role,
  calculateRiderEarning,
  localRangeUtc,
  netCollectedCents,
  reconciliationState,
  validateCodCollection,
  validatePaymentCorrection,
} from '@unideliver/shared';
import { CodPaymentModel, ICodPayment } from '../../models/cod-payment.model';
import { OrderModel } from '../../models/order.model';
import { IUser, UserModel } from '../../models/user.model';
import { AuditService } from '../audit/audit.service';
import { deliveredAtOf } from '../reports/order-record';
import { getSettings } from '../settings/settings.service';
import { emitPaymentCollected, emitPaymentCorrected } from '../../realtime/realtime.events';
import { AppError } from '../../utils/errors';

function isValidObjectId(id: string): boolean {
  return /^[a-f0-9]{24}$/i.test(id) && mongoose.isValidObjectId(id);
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object'
    && err !== null
    && 'code' in err
    && (err as { code?: unknown }).code === 11000
  );
}

function toCodPaymentRecordDto(doc: Pick<
  ICodPayment,
  | '_id'
  | 'orderId'
  | 'orderNo'
  | 'riderId'
  | 'collectionId'
  | 'method'
  | 'expected'
  | 'itemsSubtotalSnapshot'
  | 'deliveryFeeSnapshot'
  | 'riderEarning'
  | 'amountCollected'
  | 'netCollected'
  | 'corrections'
  | 'collectedAt'
  | 'collectedByUserId'
  | 'collectedByRole'
  | 'note'
>): CodPaymentRecordDto {
  return {
    id: String(doc._id),
    orderId: String(doc.orderId),
    orderNo: doc.orderNo,
    riderId: String(doc.riderId),
    collectionId: doc.collectionId,
    method: doc.method,
    expected: doc.expected,
    itemsSubtotal: doc.itemsSubtotalSnapshot,
    deliveryFee: doc.deliveryFeeSnapshot,
    riderEarning: doc.riderEarning,
    amountCollected: doc.amountCollected,
    netCollected: doc.netCollected,
    reconciliationState: reconciliationState(doc.expected, doc.amountCollected, doc.corrections),
    collectedAt: doc.collectedAt.toISOString(),
    collectedByUserId: String(doc.collectedByUserId),
    collectedByRole: doc.collectedByRole,
    ...(doc.note ? { note: doc.note } : {}),
  };
}

/**
 * Authoritative COD payment service (KIR-2 read summaries + KIR-3 atomic writes & corrections).
 */
export class PaymentsService {
  /** POST /api/v1/rider/orders/:orderId/collect-payment */
  static async collectCodPayment(
    orderId: string,
    input: CollectCodPaymentInput,
    actor: IUser,
    ip?: string,
  ): Promise<{ status: 200 | 201; data: CodPaymentRecordDto }> {
    if (!isValidObjectId(orderId)) {
      throw AppError.validationError('Invalid order ID.');
    }

    const order = await OrderModel.findById(orderId);
    if (!order) {
      throw AppError.notFound('Order not found.');
    }

    const isAssignedRider =
      actor.role === Role.RIDER
      && order.riderId !== null
      && String(order.riderId) === String(actor._id);
    if (actor.role !== Role.ADMIN && !isAssignedRider) {
      throw AppError.forbidden('You are not authorized to collect payment for this order.');
    }

    if (!order.riderId) {
      throw AppError.conflict(
        PAYMENT_ERROR_CODES.ORDER_NOT_ELIGIBLE_FOR_COD,
        'Order has no assigned rider for COD collection.',
      );
    }

    const existing = await CodPaymentModel.findOne({ orderId: order._id });
    const decision = validateCodCollection({
      orderStatus: order.status,
      expected: order.pricing.total,
      existingCollection: existing
        ? { collectionId: existing.collectionId, amountCollected: existing.amountCollected }
        : null,
      input,
    });

    if (!decision.ok) {
      throw new AppError(decision.code, decision.httpStatus, decision.message, decision.details ?? null);
    }

    if (decision.idempotentReplay && existing) {
      return { status: 200, data: toCodPaymentRecordDto(existing) };
    }

    const settings = await getSettings();
    const riderEarningPercentOfFee = settings?.riderEarningPercentOfFee ?? 100;
    const riderEarning = calculateRiderEarning(order.pricing.deliveryFee, riderEarningPercentOfFee);
    const collectedAt = new Date();
    const collectedByRole = actor.role === Role.ADMIN ? Role.ADMIN : Role.RIDER;

    let created: ICodPayment;
    try {
      created = await CodPaymentModel.create({
        orderId: order._id,
        orderNo: order.orderNo,
        customerId: order.customerId,
        riderId: order.riderId,
        collectionId: input.collectionId,
        method: PaymentMethod.COD,
        expected: order.pricing.total,
        itemsSubtotalSnapshot: order.pricing.itemsSubtotal,
        deliveryFeeSnapshot: order.pricing.deliveryFee,
        riderEarningPercentOfFeeSnapshot: riderEarningPercentOfFee,
        riderEarning,
        amountCollected: input.amountCollected,
        collectedAt,
        collectedByUserId: actor._id,
        collectedByRole,
        ...(input.note ? { note: input.note } : {}),
        corrections: [],
        netCollected: input.amountCollected,
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        const concurrent = await CodPaymentModel.findOne({ orderId: order._id });
        if (
          concurrent
          && concurrent.collectionId === input.collectionId
          && concurrent.amountCollected === input.amountCollected
        ) {
          return { status: 200, data: toCodPaymentRecordDto(concurrent) };
        }
        throw AppError.conflict(
          PAYMENT_ERROR_CODES.PAYMENT_ALREADY_COLLECTED,
          'COD payment has already been recorded for this order.',
        );
      }
      throw err;
    }

    const orderUpdate = await OrderModel.findOneAndUpdate(
      {
        _id: order._id,
        status: { $in: COD_ELIGIBLE_ORDER_STATUSES },
        'payment.status': PaymentStatus.UNPAID,
      },
      {
        $set: {
          'payment.status': PaymentStatus.COLLECTED,
          'payment.amountCollected': input.amountCollected,
          'payment.collectedAt': collectedAt,
        },
      },
      { returnDocument: 'after' },
    );

    if (!orderUpdate) {
      await CodPaymentModel.deleteOne({ _id: created._id });
      const latestOrder = await OrderModel.findById(order._id).select('status payment.status');
      if (latestOrder && !COD_ELIGIBLE_ORDER_STATUSES.includes(latestOrder.status)) {
        throw AppError.conflict(
          PAYMENT_ERROR_CODES.ORDER_NOT_ELIGIBLE_FOR_COD,
          `Order in status '${latestOrder.status}' is not eligible for COD collection.`,
        );
      }
      throw AppError.conflict(
        PAYMENT_ERROR_CODES.PAYMENT_ALREADY_COLLECTED,
        'COD payment has already been recorded for this order.',
      );
    }

    try {
      await AuditService.record({
        actor,
        action: 'payment.collect',
        entity: 'codPayment',
        entityId: String(created._id),
        before: {
          orderId: String(order._id),
          paymentStatus: PaymentStatus.UNPAID,
          amountCollected: null,
        },
        after: {
          orderId: String(order._id),
          orderNo: order.orderNo,
          collectionId: created.collectionId,
          amountCollected: created.amountCollected,
          netCollected: created.netCollected,
          riderEarning: created.riderEarning,
          collectedByRole: created.collectedByRole,
        },
        ip,
      });
    } catch (auditErr) {
      await Promise.all([
        CodPaymentModel.deleteOne({ _id: created._id }),
        OrderModel.updateOne(
          { _id: order._id },
          {
            $set: {
              'payment.status': PaymentStatus.UNPAID,
              'payment.amountCollected': null,
              'payment.collectedAt': null,
            },
          },
        ),
      ]);
      throw auditErr;
    }

    emitPaymentCollected(
      {
        eventId: `pay-col-${randomUUID()}`,
        occurredAt: collectedAt.toISOString(),
        orderId: String(order._id),
        orderNo: order.orderNo,
        amountCollected: created.amountCollected,
        netCollected: created.netCollected,
        paymentStatus: PaymentStatus.COLLECTED,
      },
      {
        riderId: String(order.riderId),
        customerId: String(order.customerId),
      },
    );

    return { status: 201, data: toCodPaymentRecordDto(created) };
  }

  /** POST /api/v1/admin/payments/:orderId/corrections */
  static async createCorrection(
    orderId: string,
    input: CreatePaymentCorrectionInput,
    admin: IUser,
    ip?: string,
  ): Promise<AdminPaymentRowDto> {
    if (!isValidObjectId(orderId)) {
      throw AppError.validationError('Invalid order ID.');
    }

    const order = await OrderModel.findById(orderId);
    if (!order) {
      throw AppError.notFound('Order not found.');
    }

    const cod = await CodPaymentModel.findOne({ orderId: order._id });
    const decision = validatePaymentCorrection({
      expected: order.pricing.total,
      collected: cod ? cod.amountCollected : null,
      corrections: cod ? cod.corrections : [],
      input,
    });

    if (!decision.ok) {
      throw new AppError(decision.code, decision.httpStatus, decision.message, decision.details ?? null);
    }

    const correctionId = new mongoose.Types.ObjectId();
    const at = new Date();

    const updatedCod = await CodPaymentModel.findOneAndUpdate(
      {
        _id: cod!._id,
        netCollected: decision.previousNetCollected,
      },
      {
        $push: {
          corrections: {
            _id: correctionId,
            type: input.type,
            amount: decision.delta,
            reason: input.reason,
            byUserId: admin._id,
            at,
          },
        },
        $set: {
          netCollected: decision.nextNetCollected,
        },
      },
      { returnDocument: 'after' },
    );

    if (!updatedCod) {
      throw AppError.conflict(
        PAYMENT_ERROR_CODES.PAYMENT_STALE,
        'Payment totals changed since you loaded this screen. Refresh and try again.',
      );
    }

    const previousOrderPaymentStatus = order.payment.status;
    const previousOrderAmountCollected = order.payment.amountCollected;
    const nextOrderPaymentStatus =
      decision.nextNetCollected === 0 ? PaymentStatus.UNPAID : PaymentStatus.COLLECTED;

    await OrderModel.updateOne(
      { _id: order._id },
      {
        $set: {
          'payment.status': nextOrderPaymentStatus,
          'payment.amountCollected': decision.nextNetCollected,
        },
      },
    );

    try {
      await AuditService.record({
        actor: admin,
        action: 'payment.correction',
        entity: 'codPayment',
        entityId: String(updatedCod._id),
        before: {
          netCollected: decision.previousNetCollected,
          state: decision.previousState,
        },
        after: {
          netCollected: decision.nextNetCollected,
          state: decision.nextState,
          correctionId: String(correctionId),
          type: input.type,
          amount: decision.delta,
          reason: input.reason,
        },
        ip,
      });
    } catch (auditErr) {
      await Promise.all([
        CodPaymentModel.updateOne(
          { _id: updatedCod._id },
          {
            $pull: { corrections: { _id: correctionId } },
            $set: { netCollected: decision.previousNetCollected },
          },
        ),
        OrderModel.updateOne(
          { _id: order._id },
          {
            $set: {
              'payment.status': previousOrderPaymentStatus,
              'payment.amountCollected': previousOrderAmountCollected,
            },
          },
        ),
      ]);
      throw auditErr;
    }

    emitPaymentCorrected(
      {
        eventId: `pay-cor-${randomUUID()}`,
        occurredAt: at.toISOString(),
        orderId: String(order._id),
        orderNo: order.orderNo,
        netCollected: updatedCod.netCollected,
        reconciliationState: decision.nextState,
      },
      {
        riderId: order.riderId ? String(order.riderId) : null,
      },
    );

    const riderId = order.riderId ? String(order.riderId) : null;
    const rider = riderId ? await UserModel.findById(riderId).select('name').lean() : null;
    const deliveredAt = deliveredAtOf(order);

    return {
      orderId: String(order._id),
      orderNo: order.orderNo,
      riderId,
      riderName: rider?.name ?? null,
      deliveredAt: (deliveredAt ?? order.updatedAt).toISOString(),
      expected: order.pricing.total,
      collected: updatedCod.amountCollected,
      corrections: updatedCod.corrections.map(c => ({
        id: String(c._id),
        amount: c.amount,
        reason: c.reason,
        byUserId: String(c.byUserId),
        at: c.at.toISOString(),
      })),
      netCollected: updatedCod.netCollected,
      state: decision.nextState,
    };
  }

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
