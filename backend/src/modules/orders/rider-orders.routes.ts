import { Router } from 'express';
import {
  acceptRiderOrderSchema,
  rejectRiderOrderSchema,
  Role,
  updateOrderStatusSchema,
} from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { OrdersController } from './orders.controller';

export const riderOrderRoutes = Router();

riderOrderRoutes.get(
  '/available',
  authenticate,
  authorize(Role.RIDER),
  (req, res, next) => {
    void OrdersController.listAvailableRiderOrders(req, res, next);
  },
);

riderOrderRoutes.get(
  '/active',
  authenticate,
  authorize(Role.RIDER),
  (req, res, next) => {
    void OrdersController.listActiveRiderOrders(req, res, next);
  },
);

riderOrderRoutes.get(
  '/:id',
  authenticate,
  authorize(Role.RIDER),
  (req, res, next) => {
    void OrdersController.getActiveRiderOrder(req, res, next);
  },
);

riderOrderRoutes.post(
  '/:id/accept',
  authenticate,
  authorize(Role.RIDER),
  validateBody(acceptRiderOrderSchema),
  (req, res, next) => {
    void OrdersController.acceptRiderOrder(req, res, next);
  },
);

riderOrderRoutes.post(
  '/:id/reject',
  authenticate,
  authorize(Role.RIDER),
  validateBody(rejectRiderOrderSchema),
  (req, res, next) => {
    void OrdersController.rejectRiderOrder(req, res, next);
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
