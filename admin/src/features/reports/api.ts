import { ReportSummaryResponse } from '@unideliver/shared';
import { adminApiClient } from '../../lib/api';

/** GET /admin/reports/summary (docs/admin/SHA-1-report-metrics.md). Totals are computed by the API. */
export const reportsApi = {
  summary(token: string | null, from: string, to: string) {
    return adminApiClient<ReportSummaryResponse>(`/admin/reports/summary?from=${from}&to=${to}`, token);
  },
};
