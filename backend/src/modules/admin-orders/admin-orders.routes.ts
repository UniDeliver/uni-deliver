import { NextFunction, Request, Response, Router } from 'express';
import { AdminOrderListQuery, Role, adminOrderListQuerySchema } from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validateQuery } from '../../middleware/validate';
import { AdminOrdersService } from './admin-orders.service';

/** Mounted at /api/v1/admin/orders. Read-only; admin role only. */
export const adminOrdersRoutes = Router();

type Handler = (req: Request, res: Response) => Promise<void>;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).catch(next);

adminOrdersRoutes.use(authenticate, authorize(Role.ADMIN));

adminOrdersRoutes.get(
  '/',
  validateQuery(adminOrderListQuerySchema),
  wrap(async (req, res) => {
    const { items, meta } = await AdminOrdersService.list(req.query as unknown as AdminOrderListQuery);
    res.json({ data: items, meta });
  }),
);

adminOrdersRoutes.get(
  '/:id',
  wrap(async (req, res) => {
    res.json({ data: await AdminOrdersService.get(String(req.params.id)) });
  }),
);
