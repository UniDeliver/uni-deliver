import { Router } from 'express';
import { UsersController } from './users.controller';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validateBody, validateQuery } from '../../middleware/validate';
import { Role } from '@unideliver/shared';
import {
  updateProfileSchema,
  createAddressSchema,
  updateAddressSchema,
  registerPushTokenSchema,
  createRiderSchema,
  updateUserStatusSchema,
  adminRiderListQuerySchema,
} from '@unideliver/shared';

export const usersRoutes = Router();
export const adminUsersRoutes = Router();

// /api/v1/users/me routes (customer, rider)
usersRoutes.patch(
  '/me',
  authenticate,
  authorize(Role.CUSTOMER, Role.RIDER, Role.ADMIN),
  validateBody(updateProfileSchema),
  UsersController.updateMe
);

usersRoutes.post(
  '/me/addresses',
  authenticate,
  authorize(Role.CUSTOMER),
  validateBody(createAddressSchema),
  UsersController.addAddress
);

usersRoutes.patch(
  '/me/addresses/:addressId',
  authenticate,
  authorize(Role.CUSTOMER),
  validateBody(updateAddressSchema),
  UsersController.updateAddress
);

usersRoutes.delete(
  '/me/addresses/:addressId',
  authenticate,
  authorize(Role.CUSTOMER),
  UsersController.deleteAddress
);

usersRoutes.post(
  '/me/push-token',
  authenticate,
  authorize(Role.CUSTOMER, Role.RIDER),
  validateBody(registerPushTokenSchema),
  UsersController.registerPushToken
);

usersRoutes.delete(
  '/me/push-token',
  authenticate,
  authorize(Role.CUSTOMER, Role.RIDER),
  UsersController.removePushToken
);

// /api/v1/admin/users and /api/v1/admin/riders routes (admin only)
adminUsersRoutes.get(
  '/riders',
  authenticate,
  authorize(Role.ADMIN),
  validateQuery(adminRiderListQuerySchema),
  UsersController.listRiders
);

adminUsersRoutes.get(
  '/riders/:id',
  authenticate,
  authorize(Role.ADMIN),
  UsersController.getRiderDetails
);

adminUsersRoutes.get(
  '/users',
  authenticate,
  authorize(Role.ADMIN),
  UsersController.listUsers
);

adminUsersRoutes.post(
  '/riders',
  authenticate,
  authorize(Role.ADMIN),
  validateBody(createRiderSchema),
  UsersController.createRider
);

adminUsersRoutes.patch(
  '/users/:id/status',
  authenticate,
  authorize(Role.ADMIN),
  validateBody(updateUserStatusSchema),
  UsersController.updateUserStatus
);
