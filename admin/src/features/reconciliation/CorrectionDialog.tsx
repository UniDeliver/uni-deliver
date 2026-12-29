'use client';

import { useState } from 'react';
import { AdminPaymentRowDto, correctionAmountCents, createPaymentCorrectionSchema, parseLkrToCents } from '@unideliver/shared';
import { Button, Modal, TextArea, TextInput } from '../../components/ui';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { AdminApiError } from '../../lib/api';
import { formatDateTime, formatLkr } from '../../lib/format';
import { paymentsSource } from './source';

const signed = (cents: number) => (cents > 0 ? `+${formatLkr(cents)}` : formatLkr(cents));

/** Adds a correction record (wireframe §4). The original collection is never changed. */
export function CorrectionDialog({
  row,
  onClose,
  onSaved,
  onConflict,
}: {
  row: AdminPaymentRowDto;
  onClose: () => void;
  onSaved: () => void;
  /** The payment changed since it was loaded (409 PAYMENT_STALE). */
  onConflict: () => void;
}) {
  const { token } = useAdminAuth();
  const [type, setType] = useState<'adjust' | 'reverse'>('adjust');
  const [amountText, setAmountText] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const net = row.netCollected;
  const amount = parseLkrToCents(amountText);
  const change = type === 'reverse' ? correctionAmountCents(net, { type }) : amount;
  const after = change === null ? null : net + change;
  const belowZero = after !== null && after < 0;
  const input = createPaymentCorrectionSchema.safeParse(
    type === 'reverse'
      ? { type, reason, expectedNetCollected: net }
      : { type, amount: amount ?? 0, reason, expectedNetCollected: net },
  );

  async function save() {
    if (!input.success) return;
    setBusy(true);
    setError(null);
    try {
      await paymentsSource.correct(token, row.orderId, input.data);
      onSaved();
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 409) {
        onConflict();
        return;
      }
      setError(err instanceof Error ? err.message : 'The correction could not be saved');
      setBusy(false);
    }
  }

  return (
    <Modal title={`Correct payment · ${row.orderNo}`} onClose={onClose}>
      <p className="text-label text-ink-soft">
        Expected {formatLkr(row.expected)} · Currently collected {formatLkr(net)}
      </p>
      <fieldset className="flex flex-wrap gap-4 text-label text-ink">
        <legend className="sr-only">Correction type</legend>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="radio" name="type" checked={type === 'adjust'} onChange={() => setType('adjust')} className="accent-brand" />
          Adjust amount
        </label>
        <label className={`flex items-center gap-2 ${net > 0 ? 'cursor-pointer' : 'opacity-40'}`}>
          <input type="radio" name="type" checked={type === 'reverse'} disabled={net <= 0} onChange={() => setType('reverse')} className="accent-brand" />
          Reverse collection
        </label>
      </fieldset>
      {type === 'adjust' && (
        <label className="block space-y-1 text-label text-ink-soft">
          Amount in LKR (use − to take money off)
          <TextInput
            className="w-full"
            inputMode="text"
            placeholder="e.g. 50.00 or -50.00"
            value={amountText}
            aria-invalid={amountText !== '' && !amount}
            onChange={e => setAmountText(e.target.value)}
          />
          {amountText !== '' && !amount && <span className="block text-xs text-danger">Enter an amount like 50.00 (not zero)</span>}
        </label>
      )}
      <label className="block space-y-1 text-label text-ink-soft">
        Reason (required, at least 10 characters)
        <TextArea rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
      </label>
      {after !== null && change !== 0 && (
        <p className={`text-label font-semibold ${after === row.expected ? 'text-secondary' : 'text-warn'}`}>
          {belowZero
            ? 'The collected amount cannot go below zero.'
            : `After this: net ${formatLkr(after)} · difference ${signed(after - row.expected)}${after === row.expected ? ' ✓' : ''}`}
        </p>
      )}
      <p className="text-xs text-outline">
        {paymentsSource.isSample
          ? 'Sample only: this is not saved and disappears when you reload the page.'
          : 'The original record is kept. This change is audited.'}
      </p>
      {error && (
        <div role="alert" className="px-4 py-2.5 rounded-xl bg-danger-container text-on-danger-container text-label">
          {error}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Back</Button>
        <Button variant="primary" disabled={busy || !input.success || belowZero} onClick={save}>
          {busy ? 'Saving…' : 'Save correction'}
        </Button>
      </div>
    </Modal>
  );
}

/** Every correction on one order, oldest first. */
export function CorrectionHistoryDialog({ row, onClose }: { row: AdminPaymentRowDto; onClose: () => void }) {
  return (
    <Modal title={`Payment history · ${row.orderNo}`} onClose={onClose}>
      <ol className="space-y-3 text-label text-ink">
        <li className="flex justify-between gap-4">
          <span>Original collection</span>
          <span className="tabular-nums">{row.collected === null ? 'Not recorded' : formatLkr(row.collected)}</span>
        </li>
        {row.corrections.map(c => (
          <li key={c.id}>
            <div className="flex justify-between gap-4">
              <span>Correction · {formatDateTime(c.at)}</span>
              <span className="tabular-nums whitespace-nowrap">{signed(c.amount)}</span>
            </div>
            <p className="text-ink-soft break-words">{c.reason}</p>
          </li>
        ))}
        <li className="flex justify-between gap-4 font-bold border-t border-line pt-3">
          <span>Net collected</span>
          <span className="tabular-nums">{formatLkr(row.netCollected)}</span>
        </li>
      </ol>
      <div className="flex justify-end">
        <Button onClick={onClose}>Close</Button>
      </div>
    </Modal>
  );
}
