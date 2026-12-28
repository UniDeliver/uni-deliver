import { Router } from 'express';
import { acceptRiderOrderSchema, Role, updateOrderStatusSchema } from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { OrdersController } from './orders.controller';

export const riderOrderRoutes = Router();

riderOrderRoutes.post(
  '/:id/accept',
  authenticate,
  authorize(Role.RIDER),
  validateBody(acceptRiderOrderSchema),
  (req, res, next) => {
    void OrdersController.acceptRiderOrder(req, res, next);
  },
);

riderOrderRoutes.patch(
  '/:id/status',
  authenticate,
  authorize(Role.RIDER),
  validateBody(updateOrderStatusSchema),
  (req, res, next) => {
    void OrdersController.updateRiderStatus(req, res, next);
  },
);
