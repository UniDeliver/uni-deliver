'use client';

import Link from 'next/link';
import { OrderStatus, stuckLevel } from '@unideliver/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Kpi,
  KpiSkeleton,
  OrderStatusBadge,
  PageHeader,
  PaymentBadge,
  SampleDataBanner,
  SkeletonRows,
  StaleNotice,
} from '../../src/components/ui';
import { useAdminQuery } from '../../src/hooks/useAdminQuery';
import { useAdminOrderRealtime } from '../../src/hooks/useAdminOrderRealtime';
import { feedbackApi } from '../../src/features/feedback/api';
import { ordersSource } from '../../src/features/orders/source';
import { reportsApi } from '../../src/features/reports/api';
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
  const report = useAdminQuery(`report:${today}`, token => reportsApi.summary(token, today, today));
  const complaints = useAdminQuery('feedback:open', token =>
    feedbackApi.list(token, new URLSearchParams({ status: 'open,in_review', kind: 'complaint', limit: '5' })),
  );
  const live = useAdminQuery('orders:live', token => ordersSource.list(token, { status: ACTIVE, page: 1, limit: 8 }));
  useAdminOrderRealtime({ reloadOrders: live.reload, reloadSummary: report.reload });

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
        {report.stale && <StaleNotice />}
        <Button
          onClick={() => {
            report.reload();
            complaints.reload();
            live.reload();
          }}
        >
          ↻ Refresh
        </Button>
      </PageHeader>

      {report.error && <ErrorState error={report.error} onRetry={report.reload} what="today's report" />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {!s ? (
          Array.from({ length: 8 }, (_, i) => <KpiSkeleton key={i} />)
        ) : (
          <>
            <Kpi
              label="Orders today"
              value={s.volume.placed}
              hint={`${s.volume.cancelled} cancelled (${formatPercent(s.volume.cancellationRate)})`}
            />
            <Kpi
              label="Delivered"
              value={s.volume.delivered}
              hint={`median ${formatMinutes(s.performance.deliveryMinutes.median)}`}
            />
            <Kpi label="Food value" value={formatLkr(s.money.grossFoodValue)} hint="owed to outlets, not income" />
            <Kpi
              label="Delivery fees"
              value={formatLkr(s.money.deliveryFees)}
              hint={`platform share ${formatLkr(s.money.platformFeeIncome)}`}
            />
            <Kpi
              label="COD collected"
              value={formatLkr(s.money.codCollected)}
              tone={s.reconciliation.ok ? 'good' : 'warn'}
              hint={
                s.reconciliation.ok
                  ? '✓ matches delivered orders'
                  : `⚠ ${formatLkr(s.reconciliation.difference)} difference`
              }
            />
            <Kpi
              label="In progress"
              value={liveSnap?.inProgress ?? '–'}
              hint={`${liveSnap?.waitingForRider ?? 0} waiting for a rider`}
              tone={liveSnap && liveSnap.waitingForRider > 0 ? 'warn' : 'default'}
            />
            <Kpi
              label="Open complaints"
              value={openComplaints ?? '–'}
              hint={highComplaints ? `${highComplaints} high priority` : 'none high priority'}
              tone={highComplaints ? 'warn' : 'default'}
            />
            <Kpi
              label="On time"
              value={formatPercent(s.performance.onTimeRate)}
              hint={`≤ ${s.performance.onTimeTargetMinutes} min from placement`}
            />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card
          className="lg:col-span-2"
          title="Live orders (in progress)"
          action={
            <Link href="/orders" className="text-xs font-semibold text-orange-400 hover:underline">
              View all →
            </Link>
          }
        >
          {ordersSource.isSample && <SampleDataBanner owner="Uthkarsha's order API (UTH-3)" />}
          {live.error && <ErrorState error={live.error} onRetry={live.reload} what="live orders" />}
          {live.loading && !live.data ? (
            <SkeletonRows rows={3} />
          ) : live.data && live.data.items.length === 0 ? (
            <EmptyState>No orders in progress right now</EmptyState>
          ) : (
            <div className="divide-y divide-slate-800/60">
              {live.data?.items.map(o => {
                const mins = minutesSince(o.statusSince, live.data!.now);
                const level = stuckLevel(o.status, mins, Boolean(o.riderId));
                return (
                  <Link key={o.id} href={`/orders/${o.id}`} className="py-3 flex items-center justify-between text-xs hover:bg-slate-800/30 -mx-2 px-2 rounded-lg">
                    <div>
                      <div className="font-bold text-slate-200">
                        {o.orderNo} · {o.restaurantName}
                      </div>
                      <div className="text-slate-400 mt-0.5">
                        {o.zoneName} · Rider: {o.riderName ?? 'Unassigned'}
                      </div>
                    </div>
                    <div className="text-right space-y-1">
                      <div className="font-extrabold text-white tabular-nums">{formatLkr(o.total)}</div>
                      <div className="flex gap-1 justify-end items-center">
                        <OrderStatusBadge status={o.status} />
                        <PaymentBadge status={o.paymentStatus} />
                        <span className={`tabular-nums ${level === 'alert' ? 'text-red-400' : level === 'warn' ? 'text-amber-400' : 'text-slate-500'}`}>
                          {mins} min{level !== 'ok' && ' ⚠'}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

        <Card title="Needs attention">
          <ul className="space-y-2 text-xs">
            {stuck.map(({ o, level }) => (
              <li key={o.id}>
                <Link href={`/orders/${o.id}`} className="flex items-center gap-2 text-slate-300 hover:text-white">
                  <Badge tone={level === 'alert' ? 'red' : 'amber'}>{level}</Badge>
                  {o.orderNo} {o.status.replace(/_/g, ' ')} for {minutesSince(o.statusSince, live.data!.now)} min
                  {ordersSource.isSample && <span className="text-amber-400/70">(sample)</span>}
                </Link>
              </li>
            ))}
            {complaints.data?.data
              .filter(f => f.priority === 'high')
              .map(f => (
                <li key={f.id}>
                  <Link href={`/feedback/${f.id}`} className="flex items-center gap-2 text-slate-300 hover:text-white">
                    <Badge tone="red">high</Badge>
                    {f.ticketNo} complaint · {f.topic.replace(/_/g, ' ')}
                  </Link>
                </li>
              ))}
            {s && !s.reconciliation.ok && (
              <li className="flex items-center gap-2 text-slate-300">
                <Badge tone="amber">COD</Badge>
                {s.reconciliation.mismatchOrderIds.length} order(s) with a cash mismatch today
              </li>
            )}
            {complaints.error && <li className="text-red-400">Couldn&apos;t load complaints.</li>}
            {stuck.length === 0 && !highComplaints && (!s || s.reconciliation.ok) && (
              <li className="text-slate-500">Nothing needs attention.</li>
            )}
          </ul>
        </Card>
      </div>
    </div>
  );
}
