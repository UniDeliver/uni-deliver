import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import {
  OrderStatus,
  PUSH_NOTIFICATION_TYPES,
  PaymentMethod,
  PaymentStatus,
  Role,
  SOCKET_EVENTS,
} from '@unideliver/shared';
import { CodPaymentModel } from '../models/cod-payment.model';
import { OrderModel } from '../models/order.model';
import {
  createInMemoryPushTransport,
  createInMemoryRealtimeEmitter,
  createNotificationAdapters,
} from '../modules/notifications/notification.adapters';
import { ApiHarness } from './api-harness';

const harness = new ApiHarness();

before(async () => {
  await harness.start('payments_summary_api');
});

after(async () => {
  await harness.stop();
});

beforeEach(async () => {
  await harness.clear();
});

async function seedDeliveredOrderWithPayment(params: {
  orderNo: string;
  customerId: mongoose.Types.ObjectId;
  riderId: mongoose.Types.ObjectId;
  collectionId: string;
  collectedAt: Date;
  itemsSubtotal: number;
  deliveryFee: number;
  riderEarning: number;
}) {
  const total = params.itemsSubtotal + params.deliveryFee;
  const order = await OrderModel.create({
    orderNo: params.orderNo,
    customerId: params.customerId,
    restaurantId: new mongoose.Types.ObjectId(),
    restaurantName: 'Main Cafeteria',
    riderId: params.riderId,
    items: [
      {
        menuItemId: new mongoose.Types.ObjectId(),
        name: 'Chicken Rice Bowl',
        unitPrice: params.itemsSubtotal,
        quantity: 1,
        subtotal: params.itemsSubtotal,
      },
    ],
    pricing: { itemsSubtotal: params.itemsSubtotal, deliveryFee: params.deliveryFee, total },
    deliveryAddress: {
      label: 'Hostel C',
      zoneName: 'Hostel Block C',
      addressLine1: 'New Girls Hostel',
    },
    status: OrderStatus.DELIVERED,
    statusHistory: [
      { status: OrderStatus.PENDING, at: params.collectedAt, byRole: Role.CUSTOMER },
      { status: OrderStatus.DELIVERED, at: params.collectedAt, byRole: Role.RIDER },
    ],
    payment: {
      method: PaymentMethod.COD,
      status: PaymentStatus.COLLECTED,
      expected: total,
      amountCollected: total,
      collectedAt: params.collectedAt,
    },
    cancellation: null,
    rejectedByRiderIds: [],
    idempotencyKey: `idem-${params.orderNo}`,
    requestFingerprint: `fp-${params.orderNo}`,
    placedAt: params.collectedAt,
  });

  const payment = await CodPaymentModel.create({
    orderId: order._id,
    orderNo: params.orderNo,
    customerId: params.customerId,
    riderId: params.riderId,
    collectionId: params.collectionId,
    method: PaymentMethod.COD,
    expected: total,
    itemsSubtotalSnapshot: params.itemsSubtotal,
    deliveryFeeSnapshot: params.deliveryFee,
    riderEarningPercentOfFeeSnapshot: 100,
    riderEarning: params.riderEarning,
    amountCollected: total,
    collectedAt: params.collectedAt,
    collectedByUserId: params.riderId,
    collectedByRole: Role.RIDER,
    corrections: [],
    netCollected: total,
  });

  return { order, payment };
}

test('CodPaymentModel enforces unique orderId and collectionId indexes', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'Customer A');
  const rider = await harness.user(Role.RIDER, 'Rider A');
  const { order } = await seedDeliveredOrderWithPayment({
    orderNo: 'UD-20261229-1001',
    customerId: customer._id as mongoose.Types.ObjectId,
    riderId: rider._id as mongoose.Types.ObjectId,
    collectionId: 'cod-unique-key-1001',
    collectedAt: new Date('2026-12-29T10:00:00.000Z'),
    itemsSubtotal: 85000,
    deliveryFee: 10000,
    riderEarning: 10000,
  });

  await assert.rejects(
    CodPaymentModel.create({
      orderId: order._id,
      orderNo: 'UD-20261229-1001',
      customerId: customer._id,
      riderId: rider._id,
      collectionId: 'cod-unique-key-1002',
      method: PaymentMethod.COD,
      expected: 95000,
      itemsSubtotalSnapshot: 85000,
      deliveryFeeSnapshot: 10000,
      riderEarningPercentOfFeeSnapshot: 100,
      riderEarning: 10000,
      amountCollected: 95000,
      collectedAt: new Date('2026-12-29T10:01:00.000Z'),
      collectedByUserId: rider._id,
      collectedByRole: Role.RIDER,
      corrections: [],
      netCollected: 95000,
    }),
  );

  await assert.rejects(
    CodPaymentModel.create({
      orderId: new mongoose.Types.ObjectId(),
      orderNo: 'UD-20261229-1002',
      customerId: customer._id,
      riderId: rider._id,
      collectionId: 'cod-unique-key-1001',
      method: PaymentMethod.COD,
      expected: 95000,
      itemsSubtotalSnapshot: 85000,
      deliveryFeeSnapshot: 10000,
      riderEarningPercentOfFeeSnapshot: 100,
      riderEarning: 10000,
      amountCollected: 95000,
      collectedAt: new Date('2026-12-29T10:01:00.000Z'),
      collectedByUserId: rider._id,
      collectedByRole: Role.RIDER,
      corrections: [],
      netCollected: 95000,
    }),
  );
});

test('invoice, rider payment history, and admin reconciliation summary APIs enforce ownership and separate earnings', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'Customer A');
  const otherCustomer = await harness.user(Role.CUSTOMER, 'Customer B');
  const rider = await harness.user(Role.RIDER, 'Rider A');
  const admin = await harness.user(Role.ADMIN, 'Admin A');

  const { order } = await seedDeliveredOrderWithPayment({
    orderNo: 'UD-20261229-2001',
    customerId: customer._id as mongoose.Types.ObjectId,
    riderId: rider._id as mongoose.Types.ObjectId,
    collectionId: 'cod-unique-key-2001',
    collectedAt: new Date('2026-12-29T10:00:00.000Z'),
    itemsSubtotal: 85000,
    deliveryFee: 10000,
    riderEarning: 10000,
  });

  // Invoice access control
  const otherInvoice = await harness.call(otherCustomer, 'GET', `/orders/${String(order._id)}/invoice`);
  assert.equal(otherInvoice.status, 403);

  const invoiceRes = await harness.call(customer, 'GET', `/orders/${String(order._id)}/invoice`);
  assert.equal(invoiceRes.status, 200);
  assert.equal(invoiceRes.body.data.pricing.total, 95000);
  assert.equal(invoiceRes.body.data.payment.reconciliationState, 'ok');

  // Rider history separates gross cash (95000) from rider earnings (10000)
  const historyRes = await harness.call(rider, 'GET', '/rider/payments/history?from=2026-12-29&to=2026-12-29');
  assert.equal(historyRes.status, 200);
  assert.equal(historyRes.body.data.summary.grossCashCollected, 95000);
  assert.equal(historyRes.body.data.summary.foodCashSubtotal, 85000);
  assert.equal(historyRes.body.data.summary.riderEarningsTotal, 10000);

  // Admin reconciliation summary
  const riderBlocked = await harness.call(rider, 'GET', '/admin/payments?from=2026-12-29&to=2026-12-29');
  assert.equal(riderBlocked.status, 403);

  const adminRes = await harness.call(admin, 'GET', '/admin/payments?from=2026-12-29&to=2026-12-29');
  assert.equal(adminRes.status, 200);
  assert.equal(adminRes.body.data.items.length, 1);
  assert.equal(adminRes.body.data.items[0].state, 'ok');
  assert.equal(adminRes.body.data.items[0].riderName, 'Rider A');
});

test('notification adapters work without live credentials using noop and in-memory doubles', async () => {
  const noop = createNotificationAdapters('noop');
  await noop.realtime.emit(SOCKET_EVENTS.ORDER_NEW, ['admins'], { orderId: '1' });
  const noopPush = await noop.push.send({
    tokens: ['ExponentPushToken[abc]'],
    title: 'New order',
    body: 'Order ready',
    data: {
      type: PUSH_NOTIFICATION_TYPES.ORDER_NEW,
      eventId: 'evt-12345678',
      orderId: '65f1a2b3c4d5e6f7a8b9c0f0',
    },
  });
  assert.deepStrictEqual(noopPush, { sent: 0, invalidTokens: [] });

  const realtime = createInMemoryRealtimeEmitter();
  await realtime.emit(SOCKET_EVENTS.PAYMENT_COLLECTED, ['admins'], { orderId: '65f1a2b3c4d5e6f7a8b9c0f0' });
  assert.equal(realtime.records.length, 1);

  const push = createInMemoryPushTransport(new Set(['bad-token']));
  const result = await push.send({
    tokens: ['good-token', 'bad-token'],
    title: 'Delivered',
    body: 'Cash collected',
    data: {
      type: PUSH_NOTIFICATION_TYPES.PAYMENT_COLLECTED,
      eventId: 'evt-87654321',
      orderId: '65f1a2b3c4d5e6f7a8b9c0f0',
    },
  });
  assert.deepStrictEqual(result, { sent: 1, invalidTokens: ['bad-token'] });
});
