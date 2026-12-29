import { ReportExportTable, ReportSummaryResponse } from '@unideliver/shared';
import { adminApiClient, adminApiDownload } from '../../lib/api';

/** GET /admin/reports/summary (docs/admin/SHA-1-report-metrics.md). Totals are computed by the API. */
export const reportsApi = {
  summary(token: string | null, from: string, to: string) {
    return adminApiClient<ReportSummaryResponse>(`/admin/reports/summary?from=${from}&to=${to}`, token);
  },
  /** GET /admin/reports/export: saves one table as a CSV file. The API records it in the audit log. */
  exportCsv(token: string | null, table: ReportExportTable, from: string, to: string) {
    return adminApiDownload(
      `/admin/reports/export?from=${from}&to=${to}&table=${table}`,
      token,
      `uni-deliver-${table}-${from}-to-${to}.csv`,
    );
  },
};
