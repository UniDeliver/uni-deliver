import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import {
  CancelOrderInput,
  CreateOrderInput,
  CustomerOrderDto,
  CustomerOrderListItemDto,
  CustomerOrderListQuery,
  RiderActiveOrderDto,
  RiderAvailableOrderDto,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Role,
  UpdateOrderStatusInput,
  ACTIVE_DELIVERY_STATUSES,
  canTransitionOrderStatus,
} from '@unideliver/shared';
import { IUser } from '../../models/user.model';
import { IOrder, OrderModel } from '../../models/order.model';
import { AppError } from '../../utils/errors';
import { findEligibleRider } from './assignment.service';
import { orderAdapters } from './order.adapters';

function requestFingerprint(input: CreateOrderInput): string {
  const canonicalInput = {
    deliveryAddressId: input.deliveryAddressId ?? null,
    items: [...input.items]
      .sort((a, b) => a.menuItemId.localeCompare(b.menuItemId))
      .map(item => ({ menuItemId: item.menuItemId, quantity: item.quantity })),
  };
  return createHash('sha256').update(JSON.stringify(canonicalInput)).digest('hex');
}

function toCustomerOrderDto(order: IOrder): CustomerOrderDto {
  return {
    id: String(order._id),
    orderNo: order.orderNo,
    placedAt: order.placedAt.toISOString(),
    status: order.status,
    restaurantName: order.restaurantName,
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
    deliveryAddress: {
      label: order.deliveryAddress.label,
      zoneName: order.deliveryAddress.zoneName,
      addressLine1: order.deliveryAddress.addressLine1,
      ...(order.deliveryAddress.landmark ? { landmark: order.deliveryAddress.landmark } : {}),
      ...(order.deliveryAddress.instructions ? { instructions: order.deliveryAddress.instructions } : {}),
    },
    payment: {
      method: order.payment.method,
      status: order.payment.status,
      expected: order.payment.expected,
      amountCollected: order.payment.amountCollected,
      collectedAt: order.payment.collectedAt?.toISOString() ?? null,
    },
    statusHistory: order.statusHistory.map(entry => ({
      status: entry.status,
      at: entry.at.toISOString(),
      byRole: entry.byRole,
      ...(entry.note ? { note: entry.note } : {}),
    })),
    cancellation: order.cancellation
      ? {
          byRole: order.cancellation.byRole,
          ...(order.cancellation.reason ? { reason: order.cancellation.reason } : {}),
          at: order.cancellation.at.toISOString(),
        }
      : null,
  };
}

function assertSameIdempotentRequest(order: IOrder, fingerprint: string): CustomerOrderDto {
  if (order.requestFingerprint !== fingerprint) {
    throw AppError.conflict(
      'IDEMPOTENCY_KEY_REUSED',
      'This idempotency key was already used with a different order request.',
    );
  }
  return toCustomerOrderDto(order);
}

function validId(id: string): boolean {
  return /^[a-f0-9]{24}$/i.test(id) && mongoose.isValidObjectId(id);
}

function nextOrderNo(): string {
  return `UD-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`;
}

export class OrdersService {
  private static toRiderActiveOrderDto(order: IOrder): RiderActiveOrderDto {
    return {
      id: String(order._id),
      orderNo: order.orderNo,
      restaurantName: order.restaurantName,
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
      deliveryAddress: {
        label: order.deliveryAddress.label,
        zoneName: order.deliveryAddress.zoneName,
        addressLine1: order.deliveryAddress.addressLine1,
        ...(order.deliveryAddress.landmark ? { landmark: order.deliveryAddress.landmark } : {}),
        ...(order.deliveryAddress.instructions ? { instructions: order.deliveryAddress.instructions } : {}),
      },
      status: order.status,
      statusHistory: order.statusHistory.map(entry => ({
        status: entry.status,
        at: entry.at.toISOString(),
        byRole: entry.byRole,
        ...(entry.note ? { note: entry.note } : {}),
      })),
      payment: {
        method: order.payment.method,
        status: order.payment.status,
        expected: order.payment.expected,
        amountCollected: order.payment.amountCollected,
        collectedAt: order.payment.collectedAt?.toISOString() ?? null,
      },
      cancellation: order.cancellation
        ? {
            byRole: order.cancellation.byRole,
            ...(order.cancellation.reason ? { reason: order.cancellation.reason } : {}),
            at: order.cancellation.at.toISOString(),
          }
        : null,
      placedAt: order.placedAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
    };
  }

  static async create(
    customer: IUser,
    input: CreateOrderInput,
    idempotencyKey: string,
  ): Promise<CustomerOrderDto> {
    if (!/^[\x21-\x7E]{1,128}$/.test(idempotencyKey)) {
      throw AppError.validationError('A valid Idempotency-Key header is required.');
    }

    const fingerprint = requestFingerprint(input);
    const keyFilter = { customerId: customer._id, idempotencyKey };
    const existing = await OrderModel.findOne(keyFilter).select('+idempotencyKey +requestFingerprint');
    if (existing) return assertSameIdempotentRequest(existing, fingerprint);

    const catalogueItems = await orderAdapters.catalogue.getItems(
      input.items.map(item => item.menuItemId),
    );
    if (catalogueItems.length !== input.items.length) {
      throw AppError.conflict('ITEM_UNAVAILABLE', 'One or more items are no longer available.');
    }
    if (catalogueItems.some(item => !item.available)) {
      throw AppError.conflict('ITEM_UNAVAILABLE', 'One or more items are no longer available.');
    }

    const restaurantId = catalogueItems[0].restaurantId;
    if (catalogueItems.some(item => item.restaurantId !== restaurantId)) {
      throw AppError.conflict('MULTIPLE_RESTAURANTS', 'A basket can only contain items from one restaurant.');
    }

    const address = await orderAdapters.addresses.resolve(customer, input.deliveryAddressId);
    if (!address) {
      throw AppError.validationError('Choose a saved address or campus drop-off point before checkout.');
    }

    const itemSnapshots = input.items.map(requested => {
      const catalogueItem = catalogueItems.find(item => item.menuItemId === requested.menuItemId);
      if (!catalogueItem) {
        throw AppError.conflict('ITEM_UNAVAILABLE', 'One or more items are no longer available.');
      }
      if (!Number.isSafeInteger(catalogueItem.unitPrice) || catalogueItem.unitPrice < 0) {
        throw AppError.internal('Catalogue returned an invalid item price.');
      }
      const subtotal = catalogueItem.unitPrice * requested.quantity;
      if (!Number.isSafeInteger(subtotal)) {
        throw AppError.internal('The order subtotal exceeds the supported amount.');
      }
      return {
        menuItemId: new mongoose.Types.ObjectId(catalogueItem.menuItemId),
        name: catalogueItem.name,
        unitPrice: catalogueItem.unitPrice,
        quantity: requested.quantity,
        subtotal,
      };
    });

    const itemsSubtotal = itemSnapshots.reduce((sum, item) => sum + item.subtotal, 0);
    const deliveryFee = await orderAdapters.deliveryFees.calculate({
      restaurantId,
      zoneId: address.zoneId,
    });
    const total = itemsSubtotal + deliveryFee;
    if (
      !Number.isSafeInteger(itemsSubtotal)
      || !Number.isSafeInteger(deliveryFee)
      || deliveryFee < 0
      || !Number.isSafeInteger(total)
    ) {
      throw AppError.internal('Order pricing returned an invalid amount.');
    }

    const createdAt = new Date();
    try {
      const created = await OrderModel.create({
        orderNo: nextOrderNo(),
        customerId: customer._id,
        restaurantId: new mongoose.Types.ObjectId(restaurantId),
        restaurantName: catalogueItems[0].restaurantName,
        riderId: null,
        items: itemSnapshots,
        pricing: { itemsSubtotal, deliveryFee, total },
        deliveryAddress: {
          label: address.label,
          zoneName: address.zoneName,
          addressLine1: address.addressLine1,
          ...(address.landmark ? { landmark: address.landmark } : {}),
          ...(address.instructions ? { instructions: address.instructions } : {}),
        },
        status: OrderStatus.PENDING,
        statusHistory: [{
          status: OrderStatus.PENDING,
          at: createdAt,
          byRole: Role.CUSTOMER,
          byUserId: customer._id,
        }],
        payment: {
          method: PaymentMethod.COD,
          status: PaymentStatus.UNPAID,
          expected: total,
          amountCollected: null,
          collectedAt: null,
        },
        cancellation: null,
        idempotencyKey,
        requestFingerprint: fingerprint,
      });
      return toCustomerOrderDto(created);
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;

      const duplicate = await OrderModel.findOne(keyFilter).select('+idempotencyKey +requestFingerprint');
      if (!duplicate) throw error;
      return assertSameIdempotentRequest(duplicate, fingerprint);
    }
  }

  static async list(
    customer: IUser,
    query: CustomerOrderListQuery,
  ): Promise<{ items: CustomerOrderListItemDto[]; meta: { page: number; limit: number; total: number } }> {
    const filter: mongoose.QueryFilter<IOrder> = { customerId: customer._id };
    if (query.status) filter.status = query.status;
    const [orders, total] = await Promise.all([
      OrderModel.find(filter)
        .sort({ placedAt: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      OrderModel.countDocuments(filter),
    ]);

    const items = orders.map(order => {
      const dto = toCustomerOrderDto(order);
      return {
        id: dto.id,
        orderNo: dto.orderNo,
        placedAt: dto.placedAt,
        status: dto.status,
        restaurantName: dto.restaurantName,
        pricing: dto.pricing,
        payment: dto.payment,
        items: dto.items,
      };
    });
    return { items, meta: { page: query.page, limit: query.limit, total } };
  }

  static async getById(customer: IUser, id: string): Promise<CustomerOrderDto> {
    if (!validId(id)) throw AppError.notFound('Order not found.');
    const order = await OrderModel.findOne({ _id: id, customerId: customer._id });
    if (!order) throw AppError.notFound('Order not found.');
    return toCustomerOrderDto(order);
  }

  static async cancel(
    customer: IUser,
    id: string,
    input: CancelOrderInput,
  ): Promise<CustomerOrderDto> {
    if (!validId(id)) throw AppError.notFound('Order not found.');

    const cancelledAt = new Date();
    const cancellation = {
      byRole: Role.CUSTOMER,
      byUserId: customer._id,
      ...(input.reason ? { reason: input.reason } : {}),
      at: cancelledAt,
    };
    const updated = await OrderModel.findOneAndUpdate(
      { _id: id, customerId: customer._id, status: OrderStatus.PENDING },
      {
        $set: { status: OrderStatus.CANCELLED, cancellation },
        $push: {
          statusHistory: {
            status: OrderStatus.CANCELLED,
            at: cancelledAt,
            byRole: Role.CUSTOMER,
            byUserId: customer._id,
            ...(input.reason ? { note: input.reason } : {}),
          },
        },
      },
      { returnDocument: 'after' },
    );
    if (updated) return toCustomerOrderDto(updated);

    const existing = await OrderModel.findOne({ _id: id, customerId: customer._id }).select('status');
    if (!existing) throw AppError.notFound('Order not found.');
    throw AppError.conflict('ORDER_NOT_CANCELLABLE', 'Only pending orders can be cancelled.');
  }

  static async listAvailableForRider(rider: IUser): Promise<RiderAvailableOrderDto[]> {
    await findEligibleRider(String(rider._id));

    const orders = await OrderModel.find({
      status: OrderStatus.PENDING,
      riderId: null,
      rejectedByRiderIds: { $ne: rider._id },
    })
      .sort({ placedAt: -1 });

    return orders.map(order => ({
      id: String(order._id),
      orderNo: order.orderNo,
      restaurantId: String(order.restaurantId),
      restaurantName: order.restaurantName,
      zoneName: order.deliveryAddress.zoneName,
      itemCount: order.items.reduce((total, item) => total + item.quantity, 0),
      deliveryFee: order.pricing.deliveryFee,
      total: order.pricing.total,
      placedAt: order.placedAt.toISOString(),
    }));
  }

  static async listActiveForRider(rider: IUser): Promise<RiderActiveOrderDto[]> {
    const orders = await OrderModel.find({
      riderId: rider._id,
      status: { $in: ACTIVE_DELIVERY_STATUSES },
    }).sort({ updatedAt: -1 });

    return orders.map(order => this.toRiderActiveOrderDto(order));
  }

  static async getActiveByIdForRider(rider: IUser, id: string): Promise<RiderActiveOrderDto> {
    if (!validId(id)) throw AppError.notFound('Order not found.');
    const order = await OrderModel.findOne({
      _id: id,
      riderId: rider._id,
      status: { $in: ACTIVE_DELIVERY_STATUSES },
    });
    if (!order) throw AppError.notFound('Order not found.');
    return this.toRiderActiveOrderDto(order);
  }

  static async reject(rider: IUser, id: string): Promise<void> {
    if (!validId(id)) throw AppError.notFound('Order not found.');

    const existing = await OrderModel.findById(id).select(
      'status riderId rejectedByRiderIds',
    );
    if (!existing) throw AppError.notFound('Order not found.');
    if (
      existing.status !== OrderStatus.PENDING
      || existing.riderId !== null
    ) {
      throw AppError.conflict(
        'ORDER_NOT_AVAILABLE',
        'This order is no longer pending and available.',
      );
    }

    if ((existing.rejectedByRiderIds ?? []).some(rejectedId => String(rejectedId) === String(rider._id))) {
    return;
    }

    const rejected = await OrderModel.updateOne(
    {
      _id: id,
      status: OrderStatus.PENDING,
      riderId: null,
      rejectedByRiderIds: { $ne: rider._id },
    },
    { $addToSet: { rejectedByRiderIds: rider._id } },
    );
    if (rejected.matchedCount !== 1) {
    throw AppError.conflict(
      'ORDER_NOT_AVAILABLE',
      'This order is no longer pending and available.',
    );
    }
  }

  static async updateRiderStatus(
    rider: IUser,
    id: string,
    input: UpdateOrderStatusInput,
  ): Promise<void> {
    if (!validId(id)) throw AppError.notFound('Order not found.');
    if (
      input.expectedStatus === OrderStatus.PENDING
      || input.status === OrderStatus.ACCEPTED
      || !canTransitionOrderStatus(input.expectedStatus, input.status, Role.RIDER)
    ) {
      throw AppError.conflict('INVALID_STATUS_TRANSITION', 'This delivery status transition is not allowed.');
    }

    const changedAt = new Date();
    const updated = await OrderModel.findOneAndUpdate(
      {
        _id: id,
        riderId: rider._id,
        status: input.expectedStatus,
        ...(input.status === OrderStatus.DELIVERED
          ? { 'payment.status': PaymentStatus.COLLECTED }
          : {}),
      },
      {
        $set: { status: input.status },
        $push: {
          statusHistory: {
            status: input.status,
            at: changedAt,
            byRole: Role.RIDER,
            byUserId: rider._id,
            ...(input.note ? { note: input.note } : {}),
          },
        },
      },
      { returnDocument: 'after' },
    );
    if (updated) return;

    const current = await OrderModel.findById(id).select('riderId status payment.status');
    if (!current || String(current.riderId) !== String(rider._id)) {
      throw AppError.notFound('Order not found.');
    }
    if (current.status === input.expectedStatus
      && input.status === OrderStatus.DELIVERED
      && current.payment.status !== PaymentStatus.COLLECTED) {
      throw AppError.conflict(
        'COD_COLLECTION_REQUIRED',
        'Record COD collection before completing this delivery.',
      );
    }
    throw AppError.conflict(
      'ORDER_STATUS_STALE',
      'The delivery status changed. Refresh the order before trying again.',
    );
  }
}
