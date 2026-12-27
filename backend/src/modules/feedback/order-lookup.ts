import mongoose from 'mongoose';
import { OrderModel } from '../../models/order.model';

/**
 * Ownership check for `orderId` on feedback (contract §3 F1): the order must exist and belong
 * to this customer, otherwise the API answers 404 ORDER_NOT_FOUND.
 */
export async function findCustomerOrder(
  orderId: string,
  customerId: string,
): Promise<{ id: string; orderNo?: string } | null> {
  if (!mongoose.isValidObjectId(orderId) || !mongoose.isValidObjectId(customerId)) return null;
  const order = await OrderModel.findOne({ _id: orderId, customerId })
    .select('orderNo')
    .lean<{ _id: unknown; orderNo?: string }>();
  return order ? { id: String(order._id), orderNo: order.orderNo } : null;
}
