import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import {
  AdminFeedbackQuery,
  Role,
  adminFeedbackQuerySchema,
  adminFeedbackResponseSchema,
  adminUpdateFeedbackSchema,
  createFeedbackSchema,
  feedbackFollowUpSchema,
} from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { rateLimit } from '../../middleware/rateLimit';
import { validateBody, validateQuery } from '../../middleware/validate';
import { IUser } from '../../models/user.model';
import { FeedbackService } from './feedback.service';

/** Customer and shared feedback routes, mounted at /api/v1/feedback (contract F1–F4). */
export const feedbackRoutes = Router();
/** Admin feedback routes, mounted at /api/v1/admin/feedback (contract F5–F7). */
export const adminFeedbackRoutes = Router();

const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

type Handler = (req: Request, res: Response) => Promise<void>;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);
const me = (req: Request) => req.user as IUser;

feedbackRoutes.post(
  '/',
  authenticate,
  authorize(Role.CUSTOMER),
  rateLimit({ name: 'feedback-create', windowMs: 60_000, max: 10, keyBy: req => String(req.user?._id ?? '') }),
  validateBody(createFeedbackSchema),
  wrap(async (req, res) => {
    res.status(201).json({ data: await FeedbackService.create(me(req), req.body) });
  }),
);

feedbackRoutes.get(
  '/mine',
  authenticate,
  authorize(Role.CUSTOMER),
  validateQuery(pageQuerySchema),
  wrap(async (req, res) => {
    const { page, limit } = req.query as unknown as z.infer<typeof pageQuerySchema>;
    const { items, meta } = await FeedbackService.listMine(me(req), page, limit);
    res.json({ data: items, meta });
  }),
);

feedbackRoutes.get(
  '/:id',
  authenticate,
  authorize(Role.CUSTOMER, Role.ADMIN),
  wrap(async (req, res) => {
    res.json({ data: await FeedbackService.getById(me(req), String(req.params.id)) });
  }),
);

feedbackRoutes.post(
  '/:id/messages',
  authenticate,
  authorize(Role.CUSTOMER),
  validateBody(feedbackFollowUpSchema),
  wrap(async (req, res) => {
    res.status(201).json({ data: await FeedbackService.addFollowUp(me(req), String(req.params.id), req.body.message) });
  }),
);

adminFeedbackRoutes.get(
  '/',
  authenticate,
  authorize(Role.ADMIN),
  validateQuery(adminFeedbackQuerySchema),
  wrap(async (req, res) => {
    const { items, meta } = await FeedbackService.adminList(req.query as unknown as AdminFeedbackQuery);
    res.json({ data: items, meta });
  }),
);

adminFeedbackRoutes.patch(
  '/:id',
  authenticate,
  authorize(Role.ADMIN),
  validateBody(adminUpdateFeedbackSchema),
  wrap(async (req, res) => {
    res.json({ data: await FeedbackService.adminUpdate(me(req), String(req.params.id), req.body) });
  }),
);

adminFeedbackRoutes.post(
  '/:id/responses',
  authenticate,
  authorize(Role.ADMIN),
  validateBody(adminFeedbackResponseSchema),
  wrap(async (req, res) => {
    res.status(201).json({ data: await FeedbackService.adminRespond(me(req), String(req.params.id), req.body) });
  }),
);
