import assert from 'node:assert/strict';
import test from 'node:test';
import { ReportSummaryResponse, computeReportSummary } from '@unideliver/shared';
import { reportCsv } from '../modules/reports/report-csv';

function withRider(riderName: string): ReportSummaryResponse {
  const summary = computeReportSummary([], '2026-12-07', '2026-12-07');
  summary.riders = [{ riderId: 'r1', riderName, delivered: 2, medianDeliveryMinutes: 34.4, onTimeRate: 0.875, riderShare: 20050 }];
  return { summary, daily: [], placedByHour: [], live: { inProgress: 0, waitingForRider: 0, oldestWaitingMinutes: null }, generatedAt: '' };
}
const riderLine = (name: string) => reportCsv(withRider(name), 'riders').split('\r\n')[1];

test('names cannot break a row or run as a spreadsheet formula', () => {
  assert.equal(riderLine('Kasun'), 'Kasun,2,34,87.5,200.5');
  assert.equal(riderLine('Silva, "Nimal"'), '"Silva, ""Nimal""",2,34,87.5,200.5');
  assert.equal(riderLine('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")",2,34,87.5,200.5`);
  for (const start of ['+', '-', '@', ' =', '\t=']) assert.ok(riderLine(`${start}1`)!.startsWith("'"), JSON.stringify(start));
});

test('an empty day gives zeros and blank cells, and the file starts with a byte order mark', () => {
  const csv = reportCsv(withRider('Kasun'), 'daily');
  assert.equal(csv[0], '\uFEFF');
  assert.equal(csv.split('\r\n')[1], 'Total,0,0,0,0,0,0,0,,');
});
