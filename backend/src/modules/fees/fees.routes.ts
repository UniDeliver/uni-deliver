import { Router } from 'express';
import { Role, feeCalculationInputSchema } from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import { FeesService } from './fees.service';

export const feesRoutes = Router();

feesRoutes.get(
  '/zones',
  authenticate,
  authorize(Role.CUSTOMER, Role.RIDER, Role.ADMIN),
  async (_req, res, next) => {
    try {
      const data = await FeesService.listActiveZones();
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  },
);

feesRoutes.post(
  '/calculate',
  authenticate,
  authorize(Role.CUSTOMER, Role.ADMIN),
  validateBody(feeCalculationInputSchema),
  async (req, res, next) => {
    try {
      const data = await FeesService.calculateQuote(req.body);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  },
);
