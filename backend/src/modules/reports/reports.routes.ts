import { NextFunction, Request, Response, Router } from 'express';
import { ReportExportQuery, ReportRangeQuery, Role, reportExportQuerySchema, reportRangeQuerySchema } from '@unideliver/shared';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validateQuery } from '../../middleware/validate';
import { IUser } from '../../models/user.model';
import { AuditService } from '../audit/audit.service';
import { reportCsv } from './report-csv';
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

/** Downloads one report table. Every export is audited (SHA-1 operations §4). */
adminReportsRoutes.get(
  '/export',
  authenticate,
  authorize(Role.ADMIN),
  validateQuery(reportExportQuerySchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { from, to, table } = req.query as unknown as ReportExportQuery;
      const csv = reportCsv(await ReportsService.summary(from, to), table);
      await AuditService.record({
        actor: req.user as IUser,
        action: 'report.export',
        entity: 'report',
        entityId: `${table}:${from}:${to}`,
        after: { table, from, to },
      });
      res
        .type('text/csv')
        .set('Content-Disposition', `attachment; filename="uni-deliver-${table}-${from}-to-${to}.csv"`)
        .set('Cache-Control', 'no-store')
        .send(csv);
    } catch (err) {
      next(err);
    }
  },
);
