import { NextFunction, Request, Response, Router } from 'express';
import {
  CancelOrderInput,
  CustomerOrderListQuery,
  Role,
  cancelOrderSchema,
  createOrderSchema,
  customerOrderListQuerySchema,
} from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { rateLimit } from '../../middleware/rateLimit';
import { validateBody, validateQuery } from '../../middleware/validate';
import { IUser } from '../../models/user.model';
import { AppError } from '../../utils/errors';
import { OrdersService } from './orders.service';

export const orderRoutes = Router();

type Handler = (req: Request, res: Response) => Promise<void>;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).catch(next);
const customerFor = (req: Request): IUser => {
  if (!req.user) throw AppError.unauthenticated();
  return req.user;
};

orderRoutes.use(authenticate, authorize(Role.CUSTOMER));

orderRoutes.post(
  '/',
  rateLimit({
    name: 'order-create',
    windowMs: 60_000,
    max: 10,
    keyBy: req => String(req.user?._id ?? ''),
  }),
  validateBody(createOrderSchema),
  wrap(async (req, res) => {
    const idempotencyKey = req.get('Idempotency-Key');
    if (!idempotencyKey) {
      throw AppError.validationError('A valid Idempotency-Key header is required.');
    }
    const order = await OrdersService.create(customerFor(req), req.body, idempotencyKey);
    res.status(201).json({ data: order });
  }),
);

orderRoutes.get(
  '/',
  validateQuery(customerOrderListQuerySchema),
  wrap(async (req, res) => {
    const query = req.query as unknown as CustomerOrderListQuery;
    const result = await OrdersService.list(customerFor(req), query);
    res.json({ data: result });
  }),
);

orderRoutes.get(
  '/:id',
  wrap(async (req, res) => {
    res.json({ data: await OrdersService.getById(customerFor(req), String(req.params.id)) });
  }),
);

orderRoutes.post(
  '/:id/cancel',
  validateBody(cancelOrderSchema),
  wrap(async (req, res) => {
    const input = req.body as CancelOrderInput;
    res.json({
      data: await OrdersService.cancel(customerFor(req), String(req.params.id), input),
    });
  }),
);
