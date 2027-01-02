'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { OrderStatus, PaymentStatus } from '@unideliver/shared';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  OrderStatusBadge,
  PageHeader,
  PaymentBadge,
  SampleDataBanner,
  SkeletonRows,
} from '../../../../src/components/ui';
import { useAdminQuery } from '../../../../src/hooks/useAdminQuery';
import { ORDER_ENDPOINTS_LIVE, OrderActionSpec, allowedOrderActions } from '../../../../src/features/orders/actions';
import { useAdminOrderRealtime } from '../../../../src/hooks/useAdminOrderRealtime';
import { OrderActionDialog } from '../../../../src/features/orders/OrderActionDialog';
import { ordersSource } from '../../../../src/features/orders/source';
import { formatDateTime, formatLkr, formatTime, humanize, minutesSince } from '../../../../src/lib/format';

/** Order detail (wireframe §3): snapshot items, timeline, separate delivery and payment state. */
export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const detail = useAdminQuery(`order:${id}`, t => ordersSource.get(t, id));
  const [action, setAction] = useState<OrderActionSpec | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useAdminOrderRealtime({
    orderId: id,
    reloadOrder: detail.reload,
  });

  const order = detail.data?.order;
  const now = detail.data?.now ?? 0;

  if (detail.loading && !detail.data) return <SkeletonRows rows={8} />;
  if (detail.error && !detail.data) return <ErrorState error={detail.error} onRetry={detail.reload} what="this order" />;
  if (!order) {
    return (
      <Card>
        <EmptyState>
          Order not found. <Link href="/orders" className="text-secondary hover:underline">Back to orders</Link>
        </EmptyState>
      </Card>
    );
  }

  const actions = allowedOrderActions(order.status, Boolean(order.riderId));
  const isDisabled = (a: OrderActionSpec) => ordersSource.isSample || !ORDER_ENDPOINTS_LIVE[a.endpoint];
  const waiting = actions.filter(isDisabled);
  const cancelled = order.status === OrderStatus.CANCELLED;
  const collected = order.payment.status === PaymentStatus.COLLECTED;

  return (
    <div className="space-y-6">
      <PageHeader
        title={order.orderNo}
        subtitle={
          <Link href="/orders" className="font-semibold text-secondary hover:underline">
            ← Orders
          </Link>
        }
      >
        <OrderStatusBadge status={order.status} />
        <PaymentBadge status={order.paymentStatus} cancelled={cancelled} />
      </PageHeader>

      {ordersSource.isSample && <SampleDataBanner note="Remove NEXT_PUBLIC_ORDERS_SOURCE=fixture to see live orders." />}
      {message && <div className="px-4 py-2.5 rounded-xl bg-warn-container/60 text-warn text-label">{message}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          <Card title="Items (snapshot at order time)">
            <div className="space-y-1.5 text-label">
              {order.items.map((it, i) => (
                <div key={i} className="flex justify-between text-ink">
                  <span>
                    {it.quantity} × {it.name}
                  </span>
                  <span className="tabular-nums">{formatLkr(it.subtotal)}</span>
                </div>
              ))}
              <div className="border-t border-line my-2" />
              <div className="flex justify-between text-ink-soft">
                <span>Items subtotal</span>
                <span className="tabular-nums">{formatLkr(order.pricing.itemsSubtotal)}</span>
              </div>
              <div className="flex justify-between text-ink-soft">
                <span>Delivery fee ({order.zoneName})</span>
                <span className="tabular-nums">{formatLkr(order.pricing.deliveryFee)}</span>
              </div>
              <div className="flex justify-between font-bold text-ink">
                <span>Total (COD)</span>
                <span className="tabular-nums">{formatLkr(order.pricing.total)}</span>
              </div>
            </div>
          </Card>

          <Card title="People and drop-off">
            <dl className="grid grid-cols-[90px_1fr] gap-y-2 text-label">
              <dt className="text-outline">Customer</dt>
              <dd className="text-ink">
                {order.customerName} · {order.customerPhoneMasked}
              </dd>
              <dt className="text-outline">Drop-off</dt>
              <dd className="text-ink">
                {order.deliveryAddress.addressLine1}
                {order.deliveryAddress.instructions && <span className="text-ink-soft"> · &ldquo;{order.deliveryAddress.instructions}&rdquo;</span>}
              </dd>
              <dt className="text-outline">Outlet</dt>
              <dd className="text-ink">{order.restaurantName}</dd>
              <dt className="text-outline">Rider</dt>
              <dd className="text-ink">
                {order.riderName ? `${order.riderName} · ${order.riderPhoneMasked ?? ''}` : 'Unassigned'}
              </dd>
            </dl>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Timeline">
            <ol className="space-y-2 text-label">
              {order.statusHistory.map((h, i) => {
                const isCurrent = i === order.statusHistory.length - 1 && !cancelled && order.status !== OrderStatus.DELIVERED;
                return (
                  <li key={i} className="flex gap-3 text-ink">
                    <span className="tabular-nums text-outline w-12">{formatTime(h.at)}</span>
                    <span>
                      {humanize(h.status)} <span className="text-outline">({h.byRole})</span>
                      {isCurrent && <span className="ml-2 text-warn">{minutesSince(h.at, now)} min</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
            {order.cancellation && (
              <p className="text-label text-ink-soft">
                Cancelled by {order.cancellation.byRole}
                {order.cancellation.reason && `: ${order.cancellation.reason}`}
              </p>
            )}
          </Card>

          <Card title="Payment (cash on delivery)">
            <div className="text-label text-ink space-y-1">
              <div>Expected {formatLkr(order.payment.expected)}</div>
              {cancelled ? (
                <div className="text-outline">No payment: order cancelled</div>
              ) : collected ? (
                <div className="text-secondary">
                  Collected {formatLkr(order.payment.amountCollected ?? 0)} at {formatDateTime(order.payment.collectedAt!)}
                </div>
              ) : (
                <div className="text-warn">Not collected yet</div>
              )}
              {order.payment.corrections.length > 0 && (
                <div className="pt-1 space-y-1">
                  <div>The rider recorded {formatLkr(order.payment.originalCollected ?? 0)}</div>
                  {order.payment.corrections.map(c => (
                    <div key={c.id} className="text-ink-soft break-words">
                      {formatDateTime(c.at)}: corrected by {c.amount > 0 ? '+' : ''}{formatLkr(c.amount)}. {c.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card title="Feedback">
            {order.feedbackTicketNos.length ? (
              <ul className="text-label text-ink">{order.feedbackTicketNos.map(t => <li key={t}>{t}</li>)}</ul>
            ) : (
              <p className="text-label text-outline">None</p>
            )}
          </Card>
        </div>
      </div>

      <Card title="Actions">
        {actions.length === 0 ? (
          <p className="text-label text-outline">No admin actions are allowed for a {humanize(order.status).toLowerCase()} order.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {actions.map(a => (
              <Button
                key={a.id}
                variant={a.danger ? 'danger' : 'secondary'}
                disabled={isDisabled(a)}
                title={isDisabled(a) ? `Needs ${a.owner}` : undefined}
                onClick={() => setAction(a)}
              >
                {a.label}
              </Button>
            ))}
          </div>
        )}
        {waiting.length > 0 && (
          <p className="text-label text-outline">
            {ordersSource.isSample
              ? 'Actions are disabled on sample data.'
              : `Not available yet: ${waiting.map(a => a.label).join(', ')}. The backend for this is not ready.`}
          </p>
        )}
      </Card>

      {action && (
        <OrderActionDialog
          action={action}
          order={order}
          onClose={() => setAction(null)}
          onDone={() => {
            setAction(null);
            detail.reload();
          }}
          onConflict={() => {
            setMessage('This order changed. The latest state has been loaded.');
            setAction(null);
            detail.reload();
          }}
        />
      )}
    </div>
  );
}
