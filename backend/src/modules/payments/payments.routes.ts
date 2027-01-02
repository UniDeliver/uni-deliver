import { Router } from 'express';
import {
  Role,
  adminPaymentsQuerySchema,
  collectCodPaymentSchema,
  createPaymentCorrectionSchema,
  riderPaymentHistoryQuerySchema,
} from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validateBody, validateQuery } from '../../middleware/validate';
import { PaymentsService } from './payments.service';

export const orderInvoiceRoutes = Router();
export const riderOrderPaymentRoutes = Router();
export const riderPaymentsRoutes = Router();
export const adminPaymentsRoutes = Router();

orderInvoiceRoutes.get(
  '/:orderId/invoice',
  authenticate,
  authorize(Role.CUSTOMER, Role.RIDER, Role.ADMIN),
  async (req, res, next) => {
    try {
      const data = await PaymentsService.getOrderInvoice(String(req.params.orderId), {
        id: String(req.user!._id),
        role: req.user!.role,
      });
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  },
);

riderOrderPaymentRoutes.post(
  '/:orderId/collect-payment',
  authenticate,
  authorize(Role.RIDER, Role.ADMIN),
  validateBody(collectCodPaymentSchema),
  async (req, res, next) => {
    try {
      const result = await PaymentsService.collectCodPayment(
        String(req.params.orderId),
        req.body,
        req.user!,
        req.ip,
      );
      res.status(result.status).json({ data: result.data });
    } catch (err) {
      next(err);
    }
  },
);

riderPaymentsRoutes.get(
  '/history',
  authenticate,
  authorize(Role.RIDER, Role.ADMIN),
  validateQuery(riderPaymentHistoryQuerySchema),
  async (req, res, next) => {
    try {
      const data = await PaymentsService.getRiderHistory(
        res.locals.query ?? req.query,
        {
          id: String(req.user!._id),
          role: req.user!.role,
        },
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  },
);

adminPaymentsRoutes.get(
  '/',
  authenticate,
  authorize(Role.ADMIN),
  validateQuery(adminPaymentsQuerySchema),
  async (req, res, next) => {
    try {
      const data = await PaymentsService.listAdminReconciliation(res.locals.query ?? req.query);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  },
);

adminPaymentsRoutes.post(
  '/:orderId/corrections',
  authenticate,
  authorize(Role.ADMIN),
  validateBody(createPaymentCorrectionSchema),
  async (req, res, next) => {
    try {
      const data = await PaymentsService.createCorrection(
        String(req.params.orderId),
        req.body,
        req.user!,
        req.ip,
      );
      res.status(201).json({ data });
    } catch (err) {
      next(err);
    }
  },
);
