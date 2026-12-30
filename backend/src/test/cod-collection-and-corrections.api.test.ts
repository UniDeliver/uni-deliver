import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import mongoose from 'mongoose';
import {
  AccountStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Role,
} from '@unideliver/shared';
import { AuditLogModel } from '../models/audit-log.model';
import { CodPaymentModel } from '../models/cod-payment.model';
import { OrderModel } from '../models/order.model';
import { SettingsModel } from '../models/settings.model';
import { ApiHarness } from './api-harness';

const harness = new ApiHarness();

before(async () => {
  await harness.start('cod_collection_corrections_api');
});

after(async () => {
  await harness.stop();
});

beforeEach(async () => {
  await harness.clear();
  await SettingsModel.create({
    _id: 'global',
    deliveryZones: [{ name: 'Hostel Block C', fee: 15000, isActive: true }],
    cancellationWindowMinutes: 5,
    serviceHours: { open: '08:00', close: '22:00', timezone: 'Asia/Colombo' },
    isAcceptingOrders: true,
    riderEarningPercentOfFee: 80,
  });
});

async function seedOrder(params: {
  orderNo: string;
  customerId: mongoose.Types.ObjectId;
  riderId: mongoose.Types.ObjectId | null;
  status: OrderStatus;
  itemsSubtotal?: number;
  deliveryFee?: number;
}) {
  const itemsSubtotal = params.itemsSubtotal ?? 85000;
  const deliveryFee = params.deliveryFee ?? 15000;
  const total = itemsSubtotal + deliveryFee;
  const now = new Date();
  return OrderModel.create({
    orderNo: params.orderNo,
    customerId: params.customerId,
    restaurantId: new mongoose.Types.ObjectId(),
    restaurantName: 'Main Cafeteria',
    riderId: params.riderId,
    items: [
      {
        menuItemId: new mongoose.Types.ObjectId(),
        name: 'Chicken Rice Bowl',
        unitPrice: itemsSubtotal,
        quantity: 1,
        subtotal: itemsSubtotal,
      },
    ],
    pricing: { itemsSubtotal, deliveryFee, total },
    deliveryAddress: {
      label: 'Hostel C',
      zoneName: 'Hostel Block C',
      addressLine1: 'New Girls Hostel',
    },
    status: params.status,
    statusHistory: [
      { status: OrderStatus.PENDING, at: now, byRole: Role.CUSTOMER },
      ...(params.status !== OrderStatus.PENDING
        ? [{ status: params.status, at: now, byRole: Role.RIDER }]
        : []),
    ],
    payment: {
      method: PaymentMethod.COD,
      status: PaymentStatus.UNPAID,
      expected: total,
      amountCollected: null,
      collectedAt: null,
    },
    cancellation: null,
    rejectedByRiderIds: [],
    idempotencyKey: `idem-${params.orderNo}`,
    requestFingerprint: `fp-${params.orderNo}`,
    placedAt: now,
  });
}

test('assigned rider collects exact COD total, writes audit log, separates earnings, and can complete delivery', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'Cust');
  const rider = await harness.user(Role.RIDER, 'Rider A');
  const order = await seedOrder({
    orderNo: 'UD-KIR3-0001',
    customerId: customer._id,
    riderId: rider._id,
    status: OrderStatus.OUT_FOR_DELIVERY,
    itemsSubtotal: 85000,
    deliveryFee: 15000,
  });

  const collectRes = await harness.call(
    rider,
    'POST',
    `/rider/orders/${order._id}/collect-payment`,
    {
      amountCollected: 100000,
      collectionId: 'cod-kir3-0001-attempt-1',
      note: 'Exact cash at hostel gate',
    },
  );

  assert.equal(collectRes.status, 201);
  const record = collectRes.body.data;
  assert.equal(record.expected, 100000);
  assert.equal(record.amountCollected, 100000);
  assert.equal(record.netCollected, 100000);
  assert.equal(record.itemsSubtotal, 85000);
  assert.equal(record.deliveryFee, 15000);
  // 80% of 15000 deliveryFee = 12000 (never food cash)
  assert.equal(record.riderEarning, 12000);
  assert.equal(record.reconciliationState, 'ok');

  const updatedOrder = await OrderModel.findById(order._id).lean();
  assert.equal(updatedOrder?.payment.status, PaymentStatus.COLLECTED);
  assert.equal(updatedOrder?.payment.amountCollected, 100000);

  const audits = await AuditLogModel.find({ action: 'payment.collect' }).lean();
  assert.equal(audits.length, 1);
  assert.equal(String(audits[0].actorId), String(rider._id));

  // Now rider can mark order delivered
  const deliverRes = await harness.call(
    rider,
    'PATCH',
    `/rider/orders/${order._id}/status`,
    { status: OrderStatus.DELIVERED, expectedStatus: OrderStatus.OUT_FOR_DELIVERY },
  );
  assert.equal(deliverRes.status, 200);

  // Rider earnings history separates gross cash from delivery-fee earning
  const historyRes = await harness.call(rider, 'GET', '/rider/payments/history');
  assert.equal(historyRes.status, 200);
  const history = historyRes.body.data;
  assert.equal(history.summary.grossCashCollected, 100000);
  assert.equal(history.summary.foodCashSubtotal, 85000);
  assert.equal(history.summary.deliveryFeeTotal, 15000);
  assert.equal(history.summary.riderEarningsTotal, 12000);
  assert.equal(history.items.length, 1);
});

test('idempotent retry returns 200 OK while duplicate or reused collectionId returns 409', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'Cust');
  const rider = await harness.user(Role.RIDER, 'Rider A');
  const order1 = await seedOrder({
    orderNo: 'UD-KIR3-0002',
    customerId: customer._id,
    riderId: rider._id,
    status: OrderStatus.OUT_FOR_DELIVERY,
  });
  const order2 = await seedOrder({
    orderNo: 'UD-KIR3-0003',
    customerId: customer._id,
    riderId: rider._id,
    status: OrderStatus.OUT_FOR_DELIVERY,
  });

  const first = await harness.call(
    rider,
    'POST',
    `/rider/orders/${order1._id}/collect-payment`,
    { amountCollected: 100000, collectionId: 'cod-idem-00000001' },
  );
  assert.equal(first.status, 201);

  // Exact retry -> 200 OK, no extra DB doc or audit log
  const retry = await harness.call(
    rider,
    'POST',
    `/rider/orders/${order1._id}/collect-payment`,
    { amountCollected: 100000, collectionId: 'cod-idem-00000001' },
  );
  assert.equal(retry.status, 200);
  assert.equal(await CodPaymentModel.countDocuments({ orderId: order1._id }), 1);
  assert.equal(await AuditLogModel.countDocuments({ action: 'payment.collect' }), 1);

  // Different collectionId on same order -> 409 PAYMENT_ALREADY_COLLECTED
  const dupOrder = await harness.call(
    rider,
    'POST',
    `/rider/orders/${order1._id}/collect-payment`,
    { amountCollected: 100000, collectionId: 'cod-idem-00000002' },
  );
  assert.equal(dupOrder.status, 409);
  assert.equal(dupOrder.body.error.code, 'PAYMENT_ALREADY_COLLECTED');

  // Reused collectionId on a different order -> 409 PAYMENT_ALREADY_COLLECTED
  const reusedKey = await harness.call(
    rider,
    'POST',
    `/rider/orders/${order2._id}/collect-payment`,
    { amountCollected: 100000, collectionId: 'cod-idem-00000001' },
  );
  assert.equal(reusedKey.status, 409);
  assert.equal(reusedKey.body.error.code, 'PAYMENT_ALREADY_COLLECTED');
});

test('rejects amount tampering, ineligible statuses, cross-rider access, and unauthorized roles', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'Cust');
  const riderA = await harness.user(Role.RIDER, 'Rider A');
  const riderB = await harness.user(Role.RIDER, 'Rider B');
  const suspendedRider = await harness.user(Role.RIDER, 'Suspended', AccountStatus.SUSPENDED);

  const outOrder = await seedOrder({
    orderNo: 'UD-KIR3-0004',
    customerId: customer._id,
    riderId: riderA._id,
    status: OrderStatus.OUT_FOR_DELIVERY,
  });
  const pickedUpOrder = await seedOrder({
    orderNo: 'UD-KIR3-0005',
    customerId: customer._id,
    riderId: riderA._id,
    status: OrderStatus.PICKED_UP,
  });

  // Amount tampering -> 422 PAYMENT_AMOUNT_MISMATCH
  const tampered = await harness.call(
    riderA,
    'POST',
    `/rider/orders/${outOrder._id}/collect-payment`,
    { amountCollected: 95000, collectionId: 'cod-tamper-00001' },
  );
  assert.equal(tampered.status, 422);
  assert.equal(tampered.body.error.code, 'PAYMENT_AMOUNT_MISMATCH');

  // Ineligible status -> 409 ORDER_NOT_ELIGIBLE_FOR_COD
  const ineligible = await harness.call(
    riderA,
    'POST',
    `/rider/orders/${pickedUpOrder._id}/collect-payment`,
    { amountCollected: 100000, collectionId: 'cod-early-000001' },
  );
  assert.equal(ineligible.status, 409);
  assert.equal(ineligible.body.error.code, 'ORDER_NOT_ELIGIBLE_FOR_COD');

  // Cross-rider access -> 403 FORBIDDEN
  const crossRider = await harness.call(
    riderB,
    'POST',
    `/rider/orders/${outOrder._id}/collect-payment`,
    { amountCollected: 100000, collectionId: 'cod-cross-000001' },
  );
  assert.equal(crossRider.status, 403);

  // Customer access -> 403 FORBIDDEN
  const customerTry = await harness.call(
    customer,
    'POST',
    `/rider/orders/${outOrder._id}/collect-payment`,
    { amountCollected: 100000, collectionId: 'cod-cust-0000001' },
  );
  assert.equal(customerTry.status, 403);

  // Suspended rider -> 403 ACCOUNT_SUSPENDED
  const suspendedTry = await harness.call(
    suspendedRider,
    'POST',
    `/rider/orders/${outOrder._id}/collect-payment`,
    { amountCollected: 100000, collectionId: 'cod-susp-0000001' },
  );
  assert.equal(suspendedTry.status, 403);
  assert.equal(suspendedTry.body.error.code, 'ACCOUNT_SUSPENDED');

  assert.equal(await CodPaymentModel.countDocuments({}), 0);
});

test('concurrent COD collection requests allow exactly one winner and never duplicate records', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'Cust');
  const rider = await harness.user(Role.RIDER, 'Rider A');
  const order = await seedOrder({
    orderNo: 'UD-KIR3-RACE-1',
    customerId: customer._id,
    riderId: rider._id,
    status: OrderStatus.OUT_FOR_DELIVERY,
  });

  const [res1, res2] = await Promise.all([
    harness.call(rider, 'POST', `/rider/orders/${order._id}/collect-payment`, {
      amountCollected: 100000,
      collectionId: 'cod-race-alpha-01',
    }),
    harness.call(rider, 'POST', `/rider/orders/${order._id}/collect-payment`, {
      amountCollected: 100000,
      collectionId: 'cod-race-beta-002',
    }),
  ]);

  const statuses = [res1.status, res2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);
  assert.equal(await CodPaymentModel.countDocuments({ orderId: order._id }), 1);

  // Concurrent identical collectionId -> safe idempotent replay
  const order2 = await seedOrder({
    orderNo: 'UD-KIR3-RACE-2',
    customerId: customer._id,
    riderId: rider._id,
    status: OrderStatus.OUT_FOR_DELIVERY,
  });
  const [same1, same2] = await Promise.all([
    harness.call(rider, 'POST', `/rider/orders/${order2._id}/collect-payment`, {
      amountCollected: 100000,
      collectionId: 'cod-race-same-001',
    }),
    harness.call(rider, 'POST', `/rider/orders/${order2._id}/collect-payment`, {
      amountCollected: 100000,
      collectionId: 'cod-race-same-001',
    }),
  ]);
  assert.ok([200, 201].includes(same1.status));
  assert.ok([200, 201].includes(same2.status));
  assert.equal(await CodPaymentModel.countDocuments({ orderId: order2._id }), 1);
});

test('admin corrections are append-only, audited, optimistic-locked, and support reversal without reverting delivery', async () => {
  const customer = await harness.user(Role.CUSTOMER, 'Cust');
  const rider = await harness.user(Role.RIDER, 'Rider A');
  const admin = await harness.user(Role.ADMIN, 'Admin');

  const uncollectedOrder = await seedOrder({
    orderNo: 'UD-KIR3-COR-0',
    customerId: customer._id,
    riderId: rider._id,
    status: OrderStatus.DELIVERED,
  });

  // Non-admin cannot create corrections
  const riderAttempt = await harness.call(
    rider,
    'POST',
    `/admin/payments/${uncollectedOrder._id}/corrections`,
    {
      type: 'adjust',
      amount: -5000,
      reason: 'Rider attempting unauthorized correction',
      expectedNetCollected: 100000,
    },
  );
  assert.equal(riderAttempt.status, 403);

  // Uncollected order -> 409 PAYMENT_NOT_COLLECTED
  const uncollectedRes = await harness.call(
    admin,
    'POST',
    `/admin/payments/${uncollectedOrder._id}/corrections`,
    {
      type: 'adjust',
      amount: 5000,
      reason: 'Cannot correct order without collection record',
      expectedNetCollected: 0,
    },
  );
  assert.equal(uncollectedRes.status, 409);
  assert.equal(uncollectedRes.body.error.code, 'PAYMENT_NOT_COLLECTED');

  // Collect payment on an order and mark delivered
  const order = await seedOrder({
    orderNo: 'UD-KIR3-COR-1',
    customerId: customer._id,
    riderId: rider._id,
    status: OrderStatus.DELIVERED,
  });
  const colRes = await harness.call(
    rider,
    'POST',
    `/rider/orders/${order._id}/collect-payment`,
    { amountCollected: 100000, collectionId: 'cod-cor-00000001' },
  );
  assert.equal(colRes.status, 201);

  // Stale expectedNetCollected -> 409 PAYMENT_STALE
  const staleRes = await harness.call(
    admin,
    'POST',
    `/admin/payments/${order._id}/corrections`,
    {
      type: 'adjust',
      amount: -5000,
      reason: 'Stale screen expected net mismatch test',
      expectedNetCollected: 90000,
    },
  );
  assert.equal(staleRes.status, 409);
  assert.equal(staleRes.body.error.code, 'PAYMENT_STALE');

  // Adjustment resulting in negative net -> 422 INVALID_CORRECTION_AMOUNT
  const negativeRes = await harness.call(
    admin,
    'POST',
    `/admin/payments/${order._id}/corrections`,
    {
      type: 'adjust',
      amount: -150000,
      reason: 'Over-deduction should be rejected by validation',
      expectedNetCollected: 100000,
    },
  );
  assert.equal(negativeRes.status, 422);
  assert.equal(negativeRes.body.error.code, 'INVALID_CORRECTION_AMOUNT');

  // Concurrent corrections against expectedNetCollected=100000 -> 1 wins (201), 1 loses (409 PAYMENT_STALE)
  const [corA, corB] = await Promise.all([
    harness.call(admin, 'POST', `/admin/payments/${order._id}/corrections`, {
      type: 'adjust',
      amount: -5000,
      reason: 'Confirmed 50 LKR short cash during reconciliation',
      expectedNetCollected: 100000,
    }),
    harness.call(admin, 'POST', `/admin/payments/${order._id}/corrections`, {
      type: 'adjust',
      amount: -2000,
      reason: 'Competing correction from second admin tab',
      expectedNetCollected: 100000,
    }),
  ]);
  const corStatuses = [corA.status, corB.status].sort((a, b) => a - b);
  assert.deepEqual(corStatuses, [201, 409]);

  const winnerData = (corA.status === 201 ? corA.body : corB.body).data;
  assert.equal(winnerData.collected, 100000); // original amountCollected untouched
  const afterAdjustNet = winnerData.netCollected;
  assert.ok(afterAdjustNet === 95000 || afterAdjustNet === 98000);
  assert.equal(winnerData.state, 'mismatch');
  assert.equal(winnerData.corrections.length, 1);

  // Reverse the remaining net amount -> net becomes 0, state becomes 'unpaid', order stays DELIVERED
  const reverseRes = await harness.call(
    admin,
    'POST',
    `/admin/payments/${order._id}/corrections`,
    {
      type: 'reverse',
      reason: 'Rider accidentally marked wrong order collected',
      expectedNetCollected: afterAdjustNet,
    },
  );
  assert.equal(reverseRes.status, 201);
  const reversed = reverseRes.body.data;
  assert.equal(reversed.collected, 100000);
  assert.equal(reversed.netCollected, 0);
  assert.equal(reversed.state, 'unpaid');
  assert.equal(reversed.corrections.length, 2);

  const syncedOrder = await OrderModel.findById(order._id).lean();
  assert.equal(syncedOrder?.status, OrderStatus.DELIVERED);
  assert.equal(syncedOrder?.payment.status, PaymentStatus.UNPAID);
  assert.equal(syncedOrder?.payment.amountCollected, 0);

  // Second reversal -> 409 PAYMENT_ALREADY_REVERSED
  const secondReverse = await harness.call(
    admin,
    'POST',
    `/admin/payments/${order._id}/corrections`,
    {
      type: 'reverse',
      reason: 'Attempting duplicate reversal on zero-net payment',
      expectedNetCollected: 0,
    },
  );
  assert.equal(secondReverse.status, 409);
  assert.equal(secondReverse.body.error.code, 'PAYMENT_ALREADY_REVERSED');

  // Verify audit logs recorded for both accepted corrections
  const corAudits = await AuditLogModel.find({ action: 'payment.correction' }).lean();
  assert.equal(corAudits.length, 2);
});
