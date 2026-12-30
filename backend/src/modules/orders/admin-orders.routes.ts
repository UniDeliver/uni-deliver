import { Router } from 'express';
import { adminAssignOrderSchema, Role } from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { OrdersController } from './orders.controller';

export const adminOrderRoutes = Router();

adminOrderRoutes.patch(
  '/:id/assign',
  authenticate,
  authorize(Role.ADMIN),
  validateBody(adminAssignOrderSchema),
  (req, res, next) => {
    void OrdersController.assignAdminOrder(req, res, next);
  },
);
