import mongoose from 'mongoose';

/**
 * Ownership check for `orderId` on feedback (contract §3 F1).
 *
 * Reads the `orders` collection directly because the Order model (Uthkarsha, UTH-2) does not
 * exist yet. Replace this with the order service once it does. Until orders are created,
 * every `orderId` returns null, so the API answers 404 ORDER_NOT_FOUND.
 */
export async function findCustomerOrder(
  orderId: string,
  customerId: string,
): Promise<{ id: string; orderNo?: string } | null> {
  if (mongoose.connection.readyState !== 1) return null;
  const order = await mongoose.connection
    .collection('orders')
    .findOne(
      { _id: new mongoose.Types.ObjectId(orderId), customerId: new mongoose.Types.ObjectId(customerId) },
      { projection: { orderNo: 1 } },
    );
  return order ? { id: String(order._id), orderNo: order.orderNo as string | undefined } : null;
}
