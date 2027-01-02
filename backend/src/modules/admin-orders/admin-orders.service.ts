import mongoose from 'mongoose';
import {
  AdminOrderDetailDto,
  AdminOrderListQuery,
  AdminOrderRowDto,
  OrderStatus,
  PageMeta,
  localRangeUtc,
} from '@unideliver/shared';
import { CodPaymentModel } from '../../models/cod-payment.model';
import { FeedbackModel } from '../../models/feedback.model';
import { OrderModel } from '../../models/order.model';
import { UserModel } from '../../models/user.model';
import { AppError } from '../../utils/errors';
import { PersonInfo, toAdminOrderDetail, toAdminOrderRow } from './admin-orders.mapper';

/**
 * Read-only admin order views (SHA-2, operations contract §1). Order writes stay with
 * Uthkarsha (UTH) and assignment with Subasinghe (SUB); this module never changes an order.
 */

type LeanOrder = Record<string, any>;

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const orderNotFound = () => new AppError('ORDER_NOT_FOUND', 404, 'Order not found.');

async function peopleFor(orders: LeanOrder[]): Promise<Map<string, PersonInfo>> {
  const ids = new Set<string>();
  for (const o of orders) {
    if (o.customerId) ids.add(String(o.customerId));
    if (o.riderId) ids.add(String(o.riderId));
  }
  if (ids.size === 0) return new Map();
  const users = await UserModel.find({ _id: { $in: [...ids] } })
    .select('name phone')
    .lean<{ _id: unknown; name?: string; phone?: string }[]>();
  return new Map(
    users.map(u => [String(u._id), { name: u.name ?? null, phone: u.phone ?? null }]),
  );
}

async function buildFilter(q: AdminOrderListQuery): Promise<Record<string, unknown>> {
  const filter: Record<string, unknown> = {};
  if (q.status?.length) filter.status = { $in: q.status };
  if (q.payment) {
    filter['payment.status'] = q.payment;
    // A cancelled order is never "unpaid" money owed (operations contract §1.2).
    if (!q.status?.length) filter.status = { $ne: OrderStatus.CANCELLED };
  }
  if (q.riderId) filter.riderId = new mongoose.Types.ObjectId(q.riderId);
  if (q.restaurantId) filter.restaurantId = new mongoose.Types.ObjectId(q.restaurantId);
  // Orders keep a zone snapshot by name only, so zoneId matches the stored zone name.
  if (q.zoneId) filter['deliveryAddress.zoneName'] = q.zoneId;
  if (q.from || q.to) {
    const { start, end } = localRangeUtc(q.from ?? q.to!, q.to ?? q.from!);
    filter.placedAt = { $gte: start, $lt: end };
  }
  if (q.q) {
    const pattern = new RegExp(escapeRegex(q.q), 'i');
    const customers = await UserModel.find({ name: pattern })
      .select('_id')
      .limit(50)
      .lean<{ _id: unknown }[]>();
    filter.$or = [
      { orderNo: pattern },
      ...(customers.length ? [{ customerId: { $in: customers.map(c => c._id) } }] : []),
    ];
  }
  return filter;
}

export class AdminOrdersService {
  /** GET /admin/orders */
  static async list(q: AdminOrderListQuery): Promise<{ items: AdminOrderRowDto[]; meta: PageMeta }> {
    const filter = await buildFilter(q);
    const sort = q.sort === 'placedAt' ? 1 : -1;
    const [orders, total] = await Promise.all([
      OrderModel.find(filter)
        .sort({ placedAt: sort, _id: sort })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .lean<LeanOrder[]>(),
      OrderModel.countDocuments(filter),
    ]);
    const people = await peopleFor(orders);
    return {
      items: orders.map(o => toAdminOrderRow(o, people)),
      meta: { page: q.page, limit: q.limit, total },
    };
  }

  /** GET /admin/orders/:id */
  static async get(id: string): Promise<AdminOrderDetailDto> {
    if (!mongoose.isValidObjectId(id)) throw orderNotFound();
    const order = await OrderModel.findById(id).lean<LeanOrder>();
    if (!order) throw orderNotFound();
    const [people, tickets, codPayment] = await Promise.all([
      peopleFor([order]),
      FeedbackModel.find({ orderId: order._id })
        .select('ticketNo')
        .sort({ createdAt: 1 })
        .lean<{ ticketNo: string }[]>(),
      CodPaymentModel.findOne({ orderId: order._id }).select('amountCollected corrections').lean<LeanOrder>(),
    ]);
    return toAdminOrderDetail(order, people, tickets.map(t => t.ticketNo), codPayment);
  }
}
