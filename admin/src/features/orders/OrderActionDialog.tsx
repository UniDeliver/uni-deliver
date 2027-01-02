'use client';

import { useState } from 'react';
import { ADMIN_REASON_MAX, ADMIN_REASON_MIN, AdminOrderDetailDto } from '@unideliver/shared';
import { Button, EmptyState, ErrorState, Modal, SkeletonRows, TextArea } from '../../components/ui';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { AdminApiError } from '../../lib/api';
import { OrderActionSpec, listAvailableRiders, runOrderAction } from './actions';

/** Confirms one admin order action: chooses a rider and asks for a reason when the action needs them. */
export function OrderActionDialog({
  action,
  order,
  onClose,
  onDone,
  onConflict,
}: {
  action: OrderActionSpec;
  order: AdminOrderDetailDto;
  onClose: () => void;
  onDone: () => void;
  /** The order changed since it was loaded (409). */
  onConflict: () => void;
}) {
  const { token } = useAdminAuth();
  const riders = useAdminQuery(action.needsRider ? 'available-riders' : null, listAvailableRiders);
  const [riderId, setRiderId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reassigning to the same rider would change nothing.
  const choices = riders.data?.filter(r => r.id !== order.riderId) ?? [];
  const ready =
    (!action.needsRider || choices.some(r => r.id === riderId)) &&
    (!action.reasonRequired || reason.trim().length >= ADMIN_REASON_MIN);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await runOrderAction(token, action.id, {
        orderId: order.id,
        expectedStatus: order.status,
        reason: reason.trim() || undefined,
        riderId: riderId || undefined,
        expectedRiderId: order.riderId ?? undefined,
      });
      onDone();
    } catch (err) {
      // Also a 409, but the order is unchanged: only the choice of rider is out of date.
      if (err instanceof AdminApiError && err.code === 'RIDER_NOT_ELIGIBLE') {
        setError('That rider is no longer available. Choose another rider.');
        setRiderId('');
        riders.reload();
        setBusy(false);
        return;
      }
      if (err instanceof AdminApiError && err.status === 409) {
        onConflict();
        return;
      }
      setError(err instanceof Error ? err.message : 'Action failed');
      setBusy(false);
    }
  }

  return (
    <Modal title={`${action.label} · ${order.orderNo}?`} onClose={onClose}>
      {action.needsRider && (
        <fieldset className="space-y-2">
          <legend className="text-label text-ink-soft">
            {order.riderName ? `Available riders (now with ${order.riderName})` : 'Available riders'}
          </legend>
          {riders.error ? (
            <ErrorState error={riders.error} onRetry={riders.reload} what="riders" />
          ) : !riders.data ? (
            <SkeletonRows rows={3} />
          ) : choices.length === 0 ? (
            <EmptyState>No other riders are available right now</EmptyState>
          ) : (
            <div className="max-h-60 overflow-y-auto space-y-1.5">
              {choices.map(r => (
                <label
                  key={r.id}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-label cursor-pointer ${
                    r.id === riderId ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-low hover:bg-surface-container text-ink'
                  }`}
                >
                  <input type="radio" name="rider" value={r.id} checked={r.id === riderId} onChange={() => setRiderId(r.id)} className="accent-brand" />
                  <span className="font-semibold">{r.name}</span>
                  <span className="ml-auto text-xs">
                    {r.activeDeliveries === 0 ? 'Free' : `${r.activeDeliveries} active`}
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}
      {action.reasonRequired && (
        <label className="block space-y-1 text-label text-ink-soft">
          Reason (required)
          <TextArea rows={3} maxLength={ADMIN_REASON_MAX} value={reason} onChange={e => setReason(e.target.value)} />
        </label>
      )}
      {error && (
        <div role="alert" className="px-4 py-2.5 rounded-xl bg-danger-container text-on-danger-container text-label">
          {error}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Back</Button>
        <Button variant={action.danger ? 'danger' : 'primary'} disabled={busy || !ready} onClick={confirm}>
          {busy ? 'Working…' : action.label}
        </Button>
      </div>
    </Modal>
  );
}
