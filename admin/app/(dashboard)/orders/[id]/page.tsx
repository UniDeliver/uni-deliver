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
  Modal,
  OrderStatusBadge,
  PageHeader,
  PaymentBadge,
  SampleDataBanner,
  SkeletonRows,
  TextArea,
} from '../../../../src/components/ui';
import { useAdminAuth } from '../../../../src/context/AdminAuthContext';
import { useAdminQuery } from '../../../../src/hooks/useAdminQuery';
import { useAdminOrderRealtime } from '../../../../src/hooks/useAdminOrderRealtime';
import { AdminApiError } from '../../../../src/lib/api';
import { OrderActionSpec, allowedOrderActions, runOrderAction } from '../../../../src/features/orders/actions';
import { ordersSource } from '../../../../src/features/orders/source';
import { usersApi } from '../../../../src/features/users/api';
import { formatDateTime, formatLkr, formatTime, humanize, minutesSince } from '../../../../src/lib/format';

/** Order detail (wireframe §3): snapshot items, timeline, separate delivery and payment state. */
export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { token } = useAdminAuth();
  const detail = useAdminQuery(`order:${id}`, t => ordersSource.get(t, id));
  const [action, setAction] = useState<OrderActionSpec | null>(null);
  const [reason, setReason] = useState('');
  const [selectedRiderId, setSelectedRiderId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const isAssignmentAction = action?.id === 'assign' || action?.id === 'reassign';
  const riderPicker = useAdminQuery(
    isAssignmentAction ? 'riders:available' : null,
    token => usersApi.listAvailableRiders(token),
  );
  useAdminOrderRealtime({
    orderId: id,
    reloadOrder: detail.reload,
    reloadRiders: riderPicker.reload,
  });

  const order = detail.data?.order;
  const now = detail.data?.now ?? 0;

  async function confirmAction() {
    if (!order || !action) return;
    setBusy(true);
    setMessage(null);
    try {
      await runOrderAction(token, action.id, {
        orderId: order.id,
        expectedStatus: order.status,
        reason: reason.trim() || undefined,
        riderId: selectedRiderId || undefined,
        expectedRiderId: order.riderId ?? undefined,
      });
      setAction(null);
      detail.reload();
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 409) {
        setMessage('This order changed. The latest state has been loaded.');
        setAction(null);
        detail.reload();
      } else {
        setMessage(err instanceof Error ? err.message : 'Action failed');
      }
    } finally {
      setBusy(false);
    }
  }

  if (detail.loading && !detail.data) return <SkeletonRows rows={8} />;
  if (detail.error && !detail.data) return <ErrorState error={detail.error} onRetry={detail.reload} what="this order" />;
  if (!order) {
    return (
      <Card>
        <EmptyState>
          Order not found. <Link href="/orders" className="text-orange-400 hover:underline">Back to orders</Link>
        </EmptyState>
      </Card>
    );
  }

  const actions = allowedOrderActions(order.status, Boolean(order.riderId));
  const cancelled = order.status === OrderStatus.CANCELLED;
  const collected = order.payment.status === PaymentStatus.COLLECTED;

  return (
    <div className="space-y-6">
      <PageHeader
        title={order.orderNo}
        subtitle={
          <Link href="/orders" className="hover:text-white">
            ← Orders
          </Link>
        }
      >
        <OrderStatusBadge status={order.status} />
        <PaymentBadge status={order.paymentStatus} cancelled={cancelled} />
      </PageHeader>

      {ordersSource.isSample && <SampleDataBanner owner="Uthkarsha's order API (GET /admin/orders/:id, UTH-3)" />}
      {message && <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">{message}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          <Card title="Items (snapshot at order time)">
            <div className="space-y-1.5 text-xs">
              {order.items.map((it, i) => (
                <div key={i} className="flex justify-between text-slate-300">
                  <span>
                    {it.quantity} × {it.name}
                  </span>
                  <span className="tabular-nums">{formatLkr(it.subtotal)}</span>
                </div>
              ))}
              <div className="border-t border-slate-800 my-2" />
              <div className="flex justify-between text-slate-400">
                <span>Items subtotal</span>
                <span className="tabular-nums">{formatLkr(order.pricing.itemsSubtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Delivery fee ({order.zoneName})</span>
                <span className="tabular-nums">{formatLkr(order.pricing.deliveryFee)}</span>
              </div>
              <div className="flex justify-between font-bold text-white">
                <span>Total (COD)</span>
                <span className="tabular-nums">{formatLkr(order.pricing.total)}</span>
              </div>
            </div>
          </Card>

          <Card title="People and drop-off">
            <dl className="grid grid-cols-[90px_1fr] gap-y-2 text-xs">
              <dt className="text-slate-500">Customer</dt>
              <dd className="text-slate-300">
                {order.customerName} · {order.customerPhoneMasked}
              </dd>
              <dt className="text-slate-500">Drop-off</dt>
              <dd className="text-slate-300">
                {order.deliveryAddress.addressLine1}
                {order.deliveryAddress.instructions && <span className="text-slate-400"> · &ldquo;{order.deliveryAddress.instructions}&rdquo;</span>}
              </dd>
              <dt className="text-slate-500">Outlet</dt>
              <dd className="text-slate-300">{order.restaurantName}</dd>
              <dt className="text-slate-500">Rider</dt>
              <dd className="text-slate-300">
                {order.riderName ? `${order.riderName} · ${order.riderPhoneMasked ?? ''}` : 'Unassigned'}
              </dd>
            </dl>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Timeline">
            <ol className="space-y-2 text-xs">
              {order.statusHistory.map((h, i) => {
                const isCurrent = i === order.statusHistory.length - 1 && !cancelled && order.status !== OrderStatus.DELIVERED;
                return (
                  <li key={i} className="flex gap-3 text-slate-300">
                    <span className="tabular-nums text-slate-500 w-12">{formatTime(h.at)}</span>
                    <span>
                      {humanize(h.status)} <span className="text-slate-500">({h.byRole})</span>
                      {isCurrent && <span className="ml-2 text-amber-400">{minutesSince(h.at, now)} min</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
            {order.cancellation && (
              <p className="text-xs text-slate-400">
                Cancelled by {order.cancellation.byRole}
                {order.cancellation.reason && `: ${order.cancellation.reason}`}
              </p>
            )}
          </Card>

          <Card title="Payment (cash on delivery)">
            <div className="text-xs text-slate-300 space-y-1">
              <div>Expected {formatLkr(order.payment.expected)}</div>
              {cancelled ? (
                <div className="text-slate-500">No payment: order cancelled</div>
              ) : collected ? (
                <div className="text-emerald-400">
                  Collected {formatLkr(order.payment.amountCollected ?? 0)} at {formatDateTime(order.payment.collectedAt!)}
                </div>
              ) : (
                <div className="text-amber-400">Not collected yet</div>
              )}
              <p className="text-slate-500 pt-1">Corrections will appear here once Kirisshoban&apos;s payment service (KIR-3) is live.</p>
            </div>
          </Card>

          <Card title="Feedback">
            {order.feedbackTicketNos.length ? (
              <ul className="text-xs text-slate-300">{order.feedbackTicketNos.map(t => <li key={t}>{t}</li>)}</ul>
            ) : (
              <p className="text-xs text-slate-500">None</p>
            )}
          </Card>
        </div>
      </div>

      <Card title="Actions">
        {actions.length === 0 ? (
          <p className="text-xs text-slate-500">No admin actions are allowed for a {humanize(order.status).toLowerCase()} order.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {actions.map(a => (
              <Button
                key={a.id}
                variant={a.danger ? 'danger' : 'secondary'}
                disabled={ordersSource.isSample}
                title={ordersSource.isSample ? `Needs ${a.owner}` : undefined}
                onClick={() => {
                  setReason('');
                  setSelectedRiderId('');
                  if (a.id === 'assign' || a.id === 'reassign') riderPicker.reload();
                  setAction(a);
                }}
              >
                {a.label}
              </Button>
            ))}
          </div>
        )}
        {ordersSource.isSample && actions.length > 0 && (
          <p className="text-xs text-slate-500">
            Actions are disabled on sample data. They call the owners&apos; services (assignment: Subasinghe; status: Uthkarsha) once those exist.
          </p>
        )}
      </Card>

      {action && (
        <Modal title={`${action.label} · ${order.orderNo}?`} onClose={() => setAction(null)}>
          {(action.id === 'assign' || action.id === 'reassign') && (
            <label className="block space-y-1 text-xs text-slate-400">
              Available rider
              <select
                value={selectedRiderId}
                onChange={event => setSelectedRiderId(event.target.value)}
                disabled={riderPicker.loading || Boolean(riderPicker.error)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
              >
                <option value="">
                  {riderPicker.loading ? 'Loading available riders…' : 'Choose a rider'}
                </option>
                {riderPicker.data?.map(rider => (
                  <option key={rider.id} value={rider.id}>
                    {rider.name} · {rider.activeDeliveries} active
                  </option>
                ))}
              </select>
              {riderPicker.error && <span className="text-red-400">{riderPicker.error.message}</span>}
              {!riderPicker.loading && !riderPicker.error && riderPicker.data?.length === 0 && (
                <span className="text-amber-400">No active, available riders right now.</span>
              )}
            </label>
          )}
          {action.reasonRequired && (
            <label className="block space-y-1 text-xs text-slate-400">
              Reason (required)
              <TextArea rows={3} maxLength={240} value={reason} onChange={e => setReason(e.target.value)} />
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setAction(null)}>Back</Button>
            <Button
              variant={action.danger ? 'danger' : 'primary'}
              disabled={
                busy
                || (isAssignmentAction && (!selectedRiderId || riderPicker.loading || Boolean(riderPicker.error)))
                || (action.reasonRequired && (reason.trim().length < 3 || reason.trim().length > 240))
              }
              onClick={confirmAction}
            >
              {busy ? 'Working…' : action.label}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
