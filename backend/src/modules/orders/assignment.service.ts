import mongoose from 'mongoose';
import { AccountStatus, AdminAssignOrderInput, OrderStatus, Role } from '@unideliver/shared';
import { IUser, UserModel } from '../../models/user.model';
import { OrderModel } from '../../models/order.model';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../../utils/errors';
import { emitOrderTaken, emitOrderUpdated } from '../../realtime/realtime.events';

import { env } from '../../config/env';

function isTransactionsUnsupported(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const err = error as { code?: unknown; codeName?: unknown; message?: unknown; originalError?: unknown };
  if (err.code === 20 || err.codeName === 'IllegalOperation') return true;
  if (typeof err.message === 'string' && (
    err.message.includes('Transaction numbers are only allowed on a replica set')
    || err.message.includes('does not support retryable writes')
  )) {
    return true;
  }
  return err.originalError ? isTransactionsUnsupported(err.originalError) : false;
}

function assertOrderId(id: string): void {
  if (!/^[a-f0-9]{24}$/i.test(id) || !mongoose.isValidObjectId(id)) {
    throw AppError.notFound('Order not found.');
  }
}

export async function findEligibleRider(id: string): Promise<IUser> {
  if (!/^[a-f0-9]{24}$/i.test(id) || !mongoose.isValidObjectId(id)) {
    throw AppError.validationError('Invalid rider ID.');
  }
  const rider = await UserModel.findOne({
    _id: id,
    role: Role.RIDER,
    status: AccountStatus.ACTIVE,
    'rider.isAvailable': true,
  });
  if (!rider) {
    throw AppError.conflict('RIDER_NOT_ELIGIBLE', 'The rider must have an active account and be available.');
  }
  return rider;
}

export class AssignmentService {
  static async accept(rider: IUser, orderId: string, ip?: string): Promise<void> {
    assertOrderId(orderId);
    const eligibleRider = await findEligibleRider(String(rider._id));
    await this.claimPendingOrder(orderId, eligibleRider, rider, ip);
  }

  static async assignOrReassign(
    admin: IUser,
    orderId: string,
    input: AdminAssignOrderInput,
    ip?: string,
  ): Promise<void> {
    assertOrderId(orderId);
    const targetRider = await findEligibleRider(input.riderId);

    if (input.expectedStatus === OrderStatus.PENDING) {
      await this.claimPendingOrder(orderId, targetRider, admin, ip);
      return;
    }

    if (input.expectedRiderId === input.riderId) {
      throw AppError.validationError('Choose a different rider for reassignment.');
    }

    let reassignedCustomerId: string | null = null;
    await this.withTransaction(async session => {
      const reassigned = await OrderModel.findOneAndUpdate(
        {
          _id: orderId,
          status: input.expectedStatus,
          riderId: new mongoose.Types.ObjectId(input.expectedRiderId),
        },
        { $set: { riderId: targetRider._id } },
        { returnDocument: 'after', session },
      );
      if (!reassigned) {
        throw AppError.conflict(
          'ORDER_ASSIGNMENT_STALE',
          'The order status or assigned rider changed. Refresh the order and try again.',
        );
      }
      reassignedCustomerId = String(reassigned.customerId);

      try {
        await AuditService.record({
          actor: admin,
          action: 'order.reassign',
          entity: 'order',
          entityId: String(reassigned._id),
          before: {
            status: input.expectedStatus,
            riderId: input.expectedRiderId,
          },
          after: {
            status: input.expectedStatus,
            riderId: String(targetRider._id),
            reason: input.reason,
          },
          ip,
        }, session);
      } catch (auditError) {
        if (!session) {
          await OrderModel.updateOne(
            { _id: orderId, status: input.expectedStatus, riderId: targetRider._id },
            { $set: { riderId: new mongoose.Types.ObjectId(input.expectedRiderId) } },
          );
        }
        throw auditError;
      }
    });

    emitOrderUpdated(
      {
        orderId,
        status: input.expectedStatus,
        riderId: input.riderId,
      },
      [input.expectedRiderId, input.riderId],
      reassignedCustomerId ?? undefined,
    );
    emitOrderTaken({ orderId });
  }

  private static async claimPendingOrder(
    orderId: string,
    targetRider: IUser,
    actor: IUser,
    ip?: string,
  ): Promise<void> {
    let acceptedCustomerId: string | null = null;
    await this.withTransaction(async session => {
      const acceptedAt = new Date();
      const accepted = await OrderModel.findOneAndUpdate(
        {
          _id: orderId,
          status: OrderStatus.PENDING,
          riderId: null,
          rejectedByRiderIds: { $ne: targetRider._id },
        },
        {
          $set: {
            status: OrderStatus.ACCEPTED,
            riderId: targetRider._id,
          },
          $push: {
            statusHistory: {
              status: OrderStatus.ACCEPTED,
              at: acceptedAt,
              byRole: actor.role,
              byUserId: actor._id,
            },
          },
        },
        { returnDocument: 'after', session },
      );
      if (!accepted) {
        throw AppError.conflict(
          'ORDER_ALREADY_TAKEN',
          'This order is no longer available for assignment.',
        );
      }
      acceptedCustomerId = String(accepted.customerId);

      try {
        await AuditService.record({
          actor,
          action: 'order.assign',
          entity: 'order',
          entityId: String(accepted._id),
          before: {
            status: OrderStatus.PENDING,
            riderId: null,
          },
          after: {
            status: OrderStatus.ACCEPTED,
            riderId: String(targetRider._id),
          },
          ip,
        }, session);
      } catch (auditError) {
        if (!session) {
          await OrderModel.updateOne(
            { _id: orderId, status: OrderStatus.ACCEPTED, riderId: targetRider._id },
            {
              $set: { status: OrderStatus.PENDING, riderId: null },
              $pop: { statusHistory: 1 },
            },
          );
        }
        throw auditError;
      }
    });

    emitOrderUpdated(
      {
        orderId,
        status: OrderStatus.ACCEPTED,
        riderId: String(targetRider._id),
      },
      [String(targetRider._id)],
      acceptedCustomerId ?? undefined,
    );
    emitOrderTaken({ orderId });
  }

  private static async withTransaction(
    operation: (session?: mongoose.ClientSession) => Promise<void>,
  ): Promise<void> {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await operation(session);
      });
    } catch (error) {
      if (isTransactionsUnsupported(error)) {
        if (env.NODE_ENV !== 'production') {
          await operation(undefined);
          return;
        }
        throw AppError.serviceUnavailable(
          'MONGODB_TRANSACTIONS_REQUIRED',
          'Assignment requires MongoDB transactions. Configure a replica set or a supported sharded deployment.',
        );
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }
}
