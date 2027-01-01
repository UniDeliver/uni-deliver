import mongoose from 'mongoose';
import { UserModel, IUser } from '../../models/user.model';
import {
  ACTIVE_DELIVERY_STATUSES,
  AdminRiderDetailsDto,
  AccountStatus,
  AdminRiderDto,
  AdminRiderListQuery,
  CreateRiderInput,
  Role,
  UpdateProfileInput,
  UpdateUserStatusInput,
  UserDto,
} from '@unideliver/shared';
import { AppError } from '../../utils/errors';
import { AuthService } from '../auth/auth.service';
import { hashPassword } from '../../utils/password';
import { OrderModel } from '../../models/order.model';

export class UsersService {
  /**
   * Update profile (name, email) for current user
   */
  static async updateMe(user: IUser, input: UpdateProfileInput): Promise<UserDto> {
    if (input.name !== undefined) {
      user.name = input.name.trim();
    }
    if (input.email !== undefined) {
      user.email = input.email ? input.email.trim() : undefined;
    }
    if (input.dropOffPoint !== undefined) {
      user.dropOffPoint = input.dropOffPoint;
    }

    await user.save();
    return AuthService.formatUserResponse(user);
  }

  /**
   * Register push notification token
   */
  static async registerPushToken(user: IUser, token: string): Promise<void> {
    if (!user.pushTokens.includes(token)) {
      user.pushTokens.push(token);
      await user.save();
    }
  }

  /**
   * Remove push notification token (called on logout)
   */
  static async removePushToken(user: IUser, token: string): Promise<void> {
    user.pushTokens = user.pushTokens.filter(t => t !== token);
    await user.save();
  }

  /**
   * Admin: Pre-create rider (SR03, Section 5.2)
   * Riders cannot self-register. Admin creates rider with phone, name, vehicleNo.
   */
  static async createRider(input: CreateRiderInput): Promise<UserDto> {
    const existing = await UserModel.findOne({ phone: input.phone });
    if (existing) {
      throw AppError.conflict('PHONE_ALREADY_EXISTS', 'A user with this phone number already exists.');
    }

    const rider = new UserModel({
      firebaseUid: null,
      // Without an initial password the rider sets one via "Forgot password" on their phone number
      passwordHash: input.password ? await hashPassword(input.password) : null,
      role: Role.RIDER,
      status: AccountStatus.ACTIVE,
      name: input.name,
      phone: input.phone,
      rider: {
        vehicleNo: input.vehicleNo,
        isAvailable: false,
      },
      pushTokens: [],
    });

    await rider.save();
    return AuthService.formatUserResponse(rider);
  }

  /**
   * Admin: List users with optional filtering
   */
  static async listUsers(role?: string, status?: string): Promise<{ users: UserDto[]; total: number }> {
    const query: Record<string, any> = {};
    if (role) query.role = role;
    if (status) query.status = status;

    const users = await UserModel.find(query).sort({ createdAt: -1 });
    return {
      users: users.map(u => AuthService.formatUserResponse(u)),
      total: users.length,
    };
  }

  /**
   * Admin rider picker. Project only the fields needed by assignment and count live deliveries.
   */
  static async listRiders(query: AdminRiderListQuery): Promise<AdminRiderDto[]> {
    const filter: Record<string, unknown> = {
      role: Role.RIDER,
      status: AccountStatus.ACTIVE,
    };
    if (query.available !== undefined) filter['rider.isAvailable'] = query.available;

    const riders = await UserModel.find(filter).select('_id name').lean();
    if (riders.length === 0) return [];

    const deliveryCounts = await OrderModel.aggregate<{
      _id: mongoose.Types.ObjectId;
      activeDeliveries: number;
    }>([
      {
        $match: {
          riderId: { $in: riders.map(rider => rider._id) },
          status: { $in: ACTIVE_DELIVERY_STATUSES },
        },
      },
      { $group: { _id: '$riderId', activeDeliveries: { $sum: 1 } } },
    ]);
    const countsByRiderId = new Map(
      deliveryCounts.map(({ _id, activeDeliveries }) => [String(_id), activeDeliveries]),
    );

    return riders.map(rider => ({
      id: String(rider._id),
      name: rider.name,
      activeDeliveries: countsByRiderId.get(String(rider._id)) ?? 0,
    }));
  }

  /**
   * Admin: Get one rider account without exposing authentication or notification secrets.
   */
  static async getRiderDetails(riderId: string): Promise<AdminRiderDetailsDto> {
    const rider = await UserModel.findOne({
      _id: riderId,
      role: Role.RIDER,
    })
      .select('_id status name phone email rider createdAt updatedAt')
      .lean();

    if (!rider) {
      throw AppError.notFound('Rider not found');
    }

    return {
      id: String(rider._id),
      role: Role.RIDER,
      status: rider.status,
      name: rider.name,
      phone: rider.phone,
      email: rider.email ?? null,
      rider: rider.rider
        ? {
            vehicleNo: rider.rider.vehicleNo,
            isAvailable: rider.rider.isAvailable,
          }
        : null,
      createdAt: rider.createdAt.toISOString(),
      updatedAt: rider.updatedAt.toISOString(),
    };
  }

  /**
   * Admin: Activate or suspend user
   */
  static async updateUserStatus(userId: string, input: UpdateUserStatusInput): Promise<UserDto> {
    const user = await UserModel.findById(userId);
    if (!user) {
      throw AppError.notFound('User not found');
    }

    if (
      user.role === Role.RIDER
      && user.status !== AccountStatus.SUSPENDED
      && input.status === AccountStatus.SUSPENDED
    ) {
      const activeDelivery = await OrderModel.exists({
        riderId: user._id,
        status: { $in: ACTIVE_DELIVERY_STATUSES },
      });
      if (activeDelivery) {
        throw AppError.conflict(
          'RIDER_HAS_ACTIVE_DELIVERIES',
          'The rider must complete all active deliveries before they can be deactivated.',
        );
      }
    }

    user.status = input.status;
    await user.save();

    return AuthService.formatUserResponse(user);
  }
}
