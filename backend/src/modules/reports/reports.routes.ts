import { NextFunction, Request, Response, Router } from 'express';
import { ReportRangeQuery, Role, reportRangeQuerySchema } from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validateQuery } from '../../middleware/validate';
import { ReportsService } from './reports.service';

/** Mounted at /api/v1/admin/reports. */
export const adminReportsRoutes = Router();

adminReportsRoutes.get(
  '/summary',
  authenticate,
  authorize(Role.ADMIN),
  validateQuery(reportRangeQuerySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { from, to } = req.query as unknown as ReportRangeQuery;
      res.json({ data: await ReportsService.summary(from, to) });
    } catch (err) {
      next(err);
    }
  },
);
