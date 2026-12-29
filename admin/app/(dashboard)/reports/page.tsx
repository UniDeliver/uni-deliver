'use client';

import { useState } from 'react';
import { REPORT_MAX_RANGE_DAYS, ReportExportTable, localRangeDays, reportRangeQuerySchema } from '@unideliver/shared';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Kpi,
  KpiSkeleton,
  PageHeader,
  SkeletonRows,
  StaleNotice,
  Table,
  Td,
  TextInput,
} from '../../../src/components/ui';
import { useAdminAuth } from '../../../src/context/AdminAuthContext';
import { useAdminQuery } from '../../../src/hooks/useAdminQuery';
import { reportsApi } from '../../../src/features/reports/api';
import {
  formatDateTime,
  formatLkr,
  formatLocalDate,
  formatMinutes,
  formatPercent,
  shiftLocalDate,
  todayLocal,
} from '../../../src/lib/format';

/** Reports (wireframe §5). Every number is computed by the API from order records. */
export default function ReportsPage() {
  const today = todayLocal();
  const [from, setFrom] = useState(shiftLocalDate(today, -6));
  const [to, setTo] = useState(today);

  const valid = reportRangeQuerySchema.safeParse({ from, to });
  const report = useAdminQuery(valid.success ? `report:${from}:${to}` : null, token => reportsApi.summary(token, from, to));
  const s = report.data?.summary;

  const { token } = useAdminAuth();
  const [exporting, setExporting] = useState<ReportExportTable | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  async function exportCsv(table: ReportExportTable) {
    setExporting(table);
    setExportError(null);
    try {
      await reportsApi.exportCsv(token, table, from, to);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setExporting(null);
    }
  }

  const exportButton = (table: ReportExportTable, label: string) => (
    <Button aria-label={`Export ${label} as CSV`} disabled={!valid.success || !report.data || exporting !== null} onClick={() => exportCsv(table)}>
      {exporting === table ? 'Exporting…' : 'Export CSV'}
    </Button>
  );

  const preset = (days: number) => {
    setTo(today);
    setFrom(shiftLocalDate(today, -(days - 1)));
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle="Calendar days in Asia/Colombo. Food value is owed to outlets and is not counted as income.">
        {report.stale && <StaleNotice />}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => preset(1)}>Today</Button>
        <Button onClick={() => preset(7)}>Last 7 days</Button>
        <Button onClick={() => preset(30)}>Last 30 days</Button>
        <label className="flex items-center gap-1.5 text-label text-ink-soft">
          From
          <TextInput type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-1.5 text-label text-ink-soft">
          To
          <TextInput type="date" value={to} min={from} max={today} onChange={e => setTo(e.target.value)} />
        </label>
      </div>

      {!valid.success && (
        <div role="alert" className="px-4 py-2.5 rounded-xl bg-danger-container text-on-danger-container text-label">
          {valid.error.issues[0]?.message ?? 'Invalid range'} (up to {REPORT_MAX_RANGE_DAYS} days)
        </div>
      )}
      {report.error && <ErrorState error={report.error} onRetry={report.reload} what="the report" />}

      {exportError && (
        <div role="alert" className="px-4 py-2.5 rounded-xl bg-danger-container text-on-danger-container text-label">
          Couldn&apos;t export the report. {exportError}
        </div>
      )}

      {valid.success && (
        <p className="text-label text-outline">
          {formatLocalDate(from)} – {formatLocalDate(to)} · {localRangeDays(from, to)} day(s)
          {report.data && ` · generated ${formatDateTime(report.data.generatedAt)}`}
        </p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {!s ? (
          Array.from({ length: 8 }, (_, i) => <KpiSkeleton key={i} />)
        ) : (
          <>
            <Kpi label="Orders placed" icon="bag" value={s.volume.placed} hint={`${s.volume.cancelled} cancelled (${formatPercent(s.volume.cancellationRate)})`} />
            <Kpi label="Delivered" icon="check" value={s.volume.delivered} hint={`${s.performance.reassignments} reassignment(s)`} />
            <Kpi label="Food value" icon="store" value={formatLkr(s.money.grossFoodValue)} hint="owed to outlets" />
            <Kpi label="Delivery fees" icon="bike" value={formatLkr(s.money.deliveryFees)} hint={`riders ${formatLkr(s.money.riderShare)} · platform ${formatLkr(s.money.platformFeeIncome)}`} />
            <Kpi
              label="COD collected (net)" icon="cash"
              value={formatLkr(s.money.codCollected)}
              tone={s.reconciliation.ok ? 'good' : 'warn'}
              hint={s.reconciliation.ok ? '✓ reconciled' : `⚠ ${formatLkr(s.reconciliation.difference)} on ${s.reconciliation.mismatchOrderIds.length} order(s)`}
            />
            <Kpi label="Average order" icon="orders" value={s.money.averageOrderValue === null ? '–' : formatLkr(s.money.averageOrderValue)} hint="food + fee per delivered order" />
            <Kpi
              label="Median delivery" icon="timer"
              value={formatMinutes(s.performance.deliveryMinutes.median)}
              hint={`90th percentile ${formatMinutes(s.performance.deliveryMinutes.p90)}`}
            />
            <Kpi label="On time" icon="chart" value={formatPercent(s.performance.onTimeRate)} hint={`≤ ${s.performance.onTimeTargetMinutes} min · accept median ${formatMinutes(s.performance.timeToAcceptMinutes.median)}`} />
          </>
        )}
      </div>

      {s && s.money.codOutstanding > 0 && (
        <div className="px-4 py-2.5 rounded-xl bg-warn-container/60 text-warn text-label">
          {formatLkr(s.money.codOutstanding)} is outstanding on delivered orders that are not marked as collected.
        </div>
      )}

      <Card title="Daily breakdown" action={exportButton('daily', 'daily breakdown')}>
        {!report.data ? (
          <SkeletonRows rows={4} />
        ) : s && s.volume.placed === 0 && s.volume.delivered === 0 && s.volume.cancelled === 0 ? (
          <EmptyState>No orders in this period</EmptyState>
        ) : (
          <Table head={['Date', 'Placed', 'Delivered', 'Cancelled', 'Food value', 'Fees', 'COD (net)', 'Median', 'On time', '']} right={[4, 5, 6]}>
            {report.data.daily.map(d => (
              <tr key={d.from}>
                <Td>{formatLocalDate(d.from)}</Td>
                <Td className="tabular-nums">{d.volume.placed}</Td>
                <Td className="tabular-nums">{d.volume.delivered}</Td>
                <Td className="tabular-nums">{d.volume.cancelled}</Td>
                <Td className="tabular-nums text-right">{formatLkr(d.money.grossFoodValue)}</Td>
                <Td className="tabular-nums text-right">{formatLkr(d.money.deliveryFees)}</Td>
                <Td className="tabular-nums text-right">{formatLkr(d.money.codCollected)}</Td>
                <Td>{formatMinutes(d.performance.deliveryMinutes.median)}</Td>
                <Td>{formatPercent(d.performance.onTimeRate)}</Td>
                <Td>{d.reconciliation.ok ? '' : <span className="text-warn">⚠ {formatLkr(d.reconciliation.difference)}</span>}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      <Card title="Riders" action={exportButton('riders', 'riders')}>
        {!s ? (
          <SkeletonRows rows={3} />
        ) : s.riders.length === 0 ? (
          <EmptyState>No deliveries in this period</EmptyState>
        ) : (
          <Table head={['Rider', 'Delivered', 'Median time', 'On time', 'Fees earned']} right={[4]}>
            {s.riders.map(r => (
              <tr key={r.riderId}>
                <Td className="font-semibold text-ink">{r.riderName ?? r.riderId}</Td>
                <Td className="tabular-nums">{r.delivered}</Td>
                <Td>{formatMinutes(r.medianDeliveryMinutes)}</Td>
                <Td>{formatPercent(r.onTimeRate)}</Td>
                <Td className="tabular-nums text-right">{formatLkr(r.riderShare)}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
