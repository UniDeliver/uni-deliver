'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { OrderStatus, PaymentStatus, stuckLevel } from '@unideliver/shared';
import {
  Card,
  EmptyState,
  ErrorState,
  FilterPills,
  LiveNotice,
  OrderStatusBadge,
  PageHeader,
  Pagination,
  PaymentBadge,
  SampleDataBanner,
  Select,
  SkeletonRows,
  Table,
  Td,
  TextInput,
} from '../../../src/components/ui';
import { LIVE_REFRESH_MS, useAdminQuery } from '../../../src/hooks/useAdminQuery';
import { useAdminQuery } from '../../../src/hooks/useAdminQuery';
import { useAdminOrderRealtime } from '../../../src/hooks/useAdminOrderRealtime';
import { ordersSource } from '../../../src/features/orders/source';
import { formatDateTime, formatLkr, minutesSince, shiftLocalDate, todayLocal } from '../../../src/lib/format';

const STATUS_GROUPS: Record<string, OrderStatus[] | undefined> = {
  all: undefined,
  active: [OrderStatus.PENDING, OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.PICKED_UP, OrderStatus.OUT_FOR_DELIVERY],
  pending: [OrderStatus.PENDING],
  delivered: [OrderStatus.DELIVERED],
  cancelled: [OrderStatus.CANCELLED],
};

const LIMIT = 20;

/** Order list (wireframe §2). Read-only; actions live on the detail page. */
export default function OrdersPage() {
  const router = useRouter();
  const [group, setGroup] = useState('all');
  const [payment, setPayment] = useState('');
  const [riderId, setRiderId] = useState('');
  const riders = useAdminQuery('orders:riders', ordersSource.listRiders);
  const [range, setRange] = useState('any');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const today = todayLocal();
  const dates =
    range === 'today' ? { from: today, to: today } : range === '7d' ? { from: shiftLocalDate(today, -6), to: today } : {};
  const filters = {
    status: STATUS_GROUPS[group],
    payment: (payment || undefined) as PaymentStatus | undefined,
    riderId: riderId || undefined,
    q: q.trim() || undefined,
    ...dates,
    page,
    limit: LIMIT,
  };
  const orders = useAdminQuery(`orders:${JSON.stringify(filters)}`, token => ordersSource.list(token, filters), {
    refreshMs: LIVE_REFRESH_MS,
  });

  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Orders" subtitle="All orders, newest first. Times are Asia/Colombo.">
        <LiveNotice updatedAt={orders.updatedAt} stale={orders.stale} />
      </PageHeader>

      {ordersSource.isSample && <SampleDataBanner note="Remove NEXT_PUBLIC_ORDERS_SOURCE=fixture to see live orders." />}

      <FilterPills
        label="Order status"
        value={group}
        onChange={reset(setGroup)}
        options={[
          { value: 'all', label: 'All' },
          { value: 'active', label: 'In progress' },
          { value: 'pending', label: 'Waiting for rider' },
          { value: 'delivered', label: 'Delivered' },
          { value: 'cancelled', label: 'Cancelled' },
        ]}
      />

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <TextInput
            placeholder="Search order no. or customer…"
            value={q}
            onChange={e => reset(setQ)(e.target.value)}
            className="w-64"
            aria-label="Search orders"
          />
          <Select
            label="Payment"
            value={payment}
            onChange={reset(setPayment)}
            options={[
              { value: '', label: 'All' },
              { value: PaymentStatus.UNPAID, label: 'Unpaid' },
              { value: PaymentStatus.COLLECTED, label: 'COD collected' },
            ]}
          />
          <Select
            label="Rider"
            value={riderId}
            onChange={reset(setRiderId)}
            options={[
              { value: '', label: riders.error ? "All (couldn't load riders)" : 'All' },
              ...(riders.data ?? []).map(r => ({ value: r.id, label: r.label })),
            ]}
          />
          <Select
            label="Placed"
            value={range}
            onChange={reset(setRange)}
            options={[
              { value: 'any', label: 'Any time' },
              { value: 'today', label: 'Today' },
              { value: '7d', label: 'Last 7 days' },
            ]}
          />
        </div>

        {orders.error && <ErrorState error={orders.error} onRetry={orders.reload} what="orders" />}

        {orders.loading && !orders.data ? (
          <SkeletonRows />
        ) : orders.data && orders.data.items.length === 0 ? (
          <EmptyState>No orders match these filters</EmptyState>
        ) : orders.data ? (
          <>
            <Table head={['Order', 'Outlet and zone', 'Customer', 'Status', 'Payment', 'Total', 'Rider', 'In status']} right={[5]}>
              {orders.data.items.map(o => {
                const mins = minutesSince(o.statusSince, orders.data!.now);
                const level = stuckLevel(o.status, mins, Boolean(o.riderId));
                return (
                  <tr key={o.id} className="hover:bg-surface-low cursor-pointer" onClick={() => router.push(`/orders/${o.id}`)}>
                    <Td>
                      <div className="font-bold text-brand">{o.orderNo}</div>
                      <div className="text-xs text-ink-soft mt-0.5">{formatDateTime(o.placedAt)}</div>
                    </Td>
                    <Td>
                      <div>{o.restaurantName}</div>
                      <div className="text-xs text-ink-soft mt-0.5">{o.zoneName}</div>
                    </Td>
                    <Td>{o.customerName}</Td>
                    <Td>
                      <OrderStatusBadge status={o.status} />
                      {o.cancelledByRole && <div className="text-xs text-outline mt-1">by {o.cancelledByRole}</div>}
                    </Td>
                    <Td>
                      <PaymentBadge status={o.paymentStatus} cancelled={o.status === OrderStatus.CANCELLED} />
                    </Td>
                    <Td className="tabular-nums text-right">{formatLkr(o.total)}</Td>
                    <Td>{o.riderName ?? <span className="text-outline">Unassigned</span>}</Td>
                    <Td className={level === 'alert' ? 'text-danger' : level === 'warn' ? 'text-warn' : 'text-outline'}>
                      {o.status === OrderStatus.DELIVERED || o.status === OrderStatus.CANCELLED ? '–' : `${mins} min`}
                      {level !== 'ok' && ' ⚠'}
                    </Td>
                  </tr>
                );
              })}
            </Table>
            <Pagination page={orders.data.meta.page} limit={orders.data.meta.limit} total={orders.data.meta.total} onPage={setPage} />
          </>
        ) : null}
      </Card>
    </div>
  );
}
