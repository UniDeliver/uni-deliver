'use client';

import Link from 'next/link';
import { OrderStatus, stuckLevel } from '@unideliver/shared';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Kpi,
  KpiSkeleton,
  LiveNotice,
  OrderStatusBadge,
  PageHeader,
  PaymentBadge,
  SampleDataBanner,
  SkeletonRows,
  Table,
  Td,
} from '../../src/components/ui';
import { Icon } from '../../src/components/icons';
import { LIVE_REFRESH_MS, useAdminQuery } from '../../src/hooks/useAdminQuery';
import { useAdminOrderRealtime } from '../../src/hooks/useAdminOrderRealtime';
import { feedbackApi } from '../../src/features/feedback/api';
import { ordersSource } from '../../src/features/orders/source';
import { reportsApi } from '../../src/features/reports/api';
import { OrdersByHourChart } from '../../src/features/reports/OrdersByHourChart';
import {
  formatLkr,
  formatLocalDate,
  formatMinutes,
  formatPercent,
  minutesSince,
  todayLocal,
} from '../../src/lib/format';

const ACTIVE = [
  OrderStatus.PENDING,
  OrderStatus.ACCEPTED,
  OrderStatus.PREPARING,
  OrderStatus.PICKED_UP,
  OrderStatus.OUT_FOR_DELIVERY,
];

/**
 * Operations overview (wireframe §1). KPI tiles come from GET /admin/reports/summary for today;
 * the live-orders panel uses the orders source (sample data until UTH-3).
 */
export default function AdminOverviewPage() {
  const today = todayLocal();
  const report = useAdminQuery(`report:${today}`, token => reportsApi.summary(token, today, today), {
    refreshMs: LIVE_REFRESH_MS,
  });
  const complaints = useAdminQuery(
    'feedback:open',
    token => feedbackApi.list(token, new URLSearchParams({ status: 'open,in_review', kind: 'complaint', limit: '5' })),
    { refreshMs: LIVE_REFRESH_MS },
  );
  const live = useAdminQuery('orders:live', token => ordersSource.list(token, { status: ACTIVE, page: 1, limit: 8 }), {
    refreshMs: LIVE_REFRESH_MS,
  });
  useAdminOrderRealtime({ reloadOrders: live.reload, reloadSummary: report.reload });
  // The page is only as fresh as its oldest panel.
  const panels = [report, complaints, live];
  const loadedAt = panels.flatMap(p => p.updatedAt ?? []);
  const updatedAt = loadedAt.length ? Math.min(...loadedAt) : null;

  const s = report.data?.summary;
  const liveSnap = report.data?.live;
  const openComplaints = complaints.data?.meta.total ?? null;
  const highComplaints = complaints.data?.data.filter(f => f.priority === 'high').length ?? 0;
  const stuck = (live.data?.items ?? [])
    .map(o => ({ o, level: stuckLevel(o.status, minutesSince(o.statusSince, live.data!.now), Boolean(o.riderId)) }))
    .filter(x => x.level !== 'ok');

  return (
    <div className="space-y-6">
      <PageHeader title="Operations overview" subtitle={`Today · ${formatLocalDate(today)} (Asia/Colombo)`}>
        <LiveNotice updatedAt={updatedAt} stale={panels.some(p => p.stale)} />
        <Button
          onClick={() => {
            report.reload();
            complaints.reload();
            live.reload();
          }}
        >
          <span className="flex items-center gap-2">
            <Icon name="refresh" className="w-4 h-4" /> Refresh
          </span>
        </Button>
      </PageHeader>

      {report.error && <ErrorState error={report.error} onRetry={report.reload} what="today's report" />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {!s ? (
          Array.from({ length: 8 }, (_, i) => <KpiSkeleton key={i} />)
        ) : (
          <>
            <Kpi
              label="Orders today" icon="bag"
              value={s.volume.placed}
              hint={`${s.volume.cancelled} cancelled (${formatPercent(s.volume.cancellationRate)})`}
            />
            <Kpi
              label="Delivered" icon="check"
              value={s.volume.delivered}
              hint={`median ${formatMinutes(s.performance.deliveryMinutes.median)}`}
            />
            <Kpi label="Food value" icon="store" value={formatLkr(s.money.grossFoodValue)} hint="owed to outlets, not income" />
            <Kpi
              label="Delivery fees" icon="bike"
              value={formatLkr(s.money.deliveryFees)}
              hint={`platform share ${formatLkr(s.money.platformFeeIncome)}`}
            />
            <Kpi
              label="COD collected" icon="cash"
              value={formatLkr(s.money.codCollected)}
              tone={s.reconciliation.ok ? 'good' : 'warn'}
              hint={
                s.reconciliation.ok
                  ? '✓ matches delivered orders'
                  : `⚠ ${formatLkr(s.reconciliation.difference)} difference`
              }
            />
            <Kpi
              label="In progress" icon="truck"
              value={liveSnap?.inProgress ?? '–'}
              hint={`${liveSnap?.waitingForRider ?? 0} waiting for a rider`}
              tone={liveSnap && liveSnap.waitingForRider > 0 ? 'warn' : 'default'}
            />
            <Kpi
              label="Open complaints" icon="chat"
              value={openComplaints ?? '–'}
              hint={highComplaints ? `${highComplaints} high priority` : 'none high priority'}
              tone={highComplaints ? 'warn' : 'default'}
            />
            <Kpi
              label="On time" icon="timer"
              value={formatPercent(s.performance.onTimeRate)}
              hint={`≤ ${s.performance.onTimeTargetMinutes} min from placement`}
            />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <Card
          className="xl:col-span-2 min-w-0"
          title="Live orders in progress"
          action={
            <Link href="/orders" className="text-label font-semibold text-secondary hover:underline">
              View all →
            </Link>
          }
        >
          {ordersSource.isSample && <SampleDataBanner note="Remove NEXT_PUBLIC_ORDERS_SOURCE=fixture to see live orders." />}
          {live.error && <ErrorState error={live.error} onRetry={live.reload} what="live orders" />}
          {live.loading && !live.data ? (
            <SkeletonRows rows={3} />
          ) : live.data && live.data.items.length === 0 ? (
            <EmptyState>No orders in progress right now</EmptyState>
          ) : (
            <Table head={['Order', 'Drop-off', 'Rider', 'Status', 'Total']}>
              {live.data?.items.map(o => {
                const mins = minutesSince(o.statusSince, live.data!.now);
                const level = stuckLevel(o.status, mins, Boolean(o.riderId));
                return (
                  <tr key={o.id} className="relative hover:bg-surface-low">
                    <Td>
                      {/* The link's ::after covers the row, so the whole row is clickable. */}
                      <Link href={`/orders/${o.id}`} className="font-bold text-brand after:absolute after:inset-0">
                        {o.orderNo}
                      </Link>
                      <div className="text-xs text-ink-soft mt-0.5">{o.restaurantName}</div>
                    </Td>
                    <Td>
                      <span className="flex items-center gap-1.5">
                        <Icon name="pin" className="w-4 h-4 text-accent" /> {o.zoneName}
                      </span>
                    </Td>
                    <Td>
                      {o.riderName ? (
                        <span className="flex items-center gap-2">
                          <Avatar name={o.riderName} /> {o.riderName}
                        </span>
                      ) : (
                        <span className="text-outline">Unassigned</span>
                      )}
                    </Td>
                    <Td>
                      <OrderStatusBadge status={o.status} />
                      <div className={`text-xs mt-1 tabular-nums ${level === 'alert' ? 'text-danger font-semibold' : level === 'warn' ? 'text-warn font-semibold' : 'text-outline'}`}>
                        {mins} min{level !== 'ok' && ' ⚠'}
                      </div>
                    </Td>
                    <Td>
                      <div className="font-bold tabular-nums mb-1">{formatLkr(o.total)}</div>
                      <PaymentBadge status={o.paymentStatus} />
                    </Td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>

        <Card title="Needs attention">
          <ul className="space-y-2 text-label">
            {stuck.map(({ o, level }) => (
              <li key={o.id}>
                <Link href={`/orders/${o.id}`} className="flex items-center gap-2.5 p-3 rounded-xl bg-surface-low hover:bg-surface-container transition-colors">
                  <Badge tone={level === 'alert' ? 'red' : 'amber'}>{level}</Badge>
                  {o.orderNo} {o.status.replace(/_/g, ' ')} for {minutesSince(o.statusSince, live.data!.now)} min
                  {ordersSource.isSample && <span className="text-warn">(sample)</span>}
                </Link>
              </li>
            ))}
            {complaints.data?.data
              .filter(f => f.priority === 'high')
              .map(f => (
                <li key={f.id}>
                  <Link href={`/feedback/${f.id}`} className="flex items-center gap-2.5 p-3 rounded-xl bg-surface-low hover:bg-surface-container transition-colors">
                    <Badge tone="red">high</Badge>
                    {f.ticketNo} complaint · {f.topic.replace(/_/g, ' ')}
                  </Link>
                </li>
              ))}
            {s && !s.reconciliation.ok && (
              <li className="flex items-center gap-2.5 p-3 rounded-xl bg-surface-low">
                <Badge tone="amber">COD</Badge>
                {s.reconciliation.mismatchOrderIds.length} order(s) with a cash mismatch today
              </li>
            )}
            {complaints.error && <li className="text-danger">Couldn&apos;t load complaints.</li>}
            {stuck.length === 0 && !highComplaints && (!s || s.reconciliation.ok) && (
              <li className="text-outline">Nothing needs attention.</li>
            )}
          </ul>
        </Card>
      </div>

      <Card title="Orders placed today, by hour">
        {report.data ? <OrdersByHourChart hours={report.data.placedByHour} /> : <SkeletonRows rows={3} />}
      </Card>
    </div>
  );
}
