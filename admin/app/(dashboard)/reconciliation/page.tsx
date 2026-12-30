'use client';

import { useState } from 'react';
import {
  AdminPaymentRowDto,
  RECONCILIATION_STATES,
  ReconciliationState,
  adminPaymentsQuerySchema,
  cashTotals,
  cashTotalsByRider,
} from '@unideliver/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Kpi,
  KpiSkeleton,
  PageHeader,
  SampleDataBanner,
  Select,
  SkeletonRows,
  StaleNotice,
  Table,
  Td,
  TextInput,
} from '../../../src/components/ui';
import { CorrectionDialog, CorrectionHistoryDialog } from '../../../src/features/reconciliation/CorrectionDialog';
import { SAMPLE_FROM, SAMPLE_TO } from '../../../src/features/reconciliation/fixtures';
import { paymentsSource } from '../../../src/features/reconciliation/source';
import { useAdminQuery } from '../../../src/hooks/useAdminQuery';
import { formatDateTime, formatLkr, todayLocal } from '../../../src/lib/format';

const STATE_TONES = { ok: 'green', mismatch: 'red', unpaid: 'amber', corrected: 'blue' } as const;
const STATE_LABELS: Record<ReconciliationState, string> = { ok: 'OK', mismatch: 'Mismatch', unpaid: 'Unpaid', corrected: 'Corrected' };

/** "1,350.00": the table title names the currency, which keeps every column visible on small laptops. */
const amount = (cents: number) => formatLkr(cents).replace('LKR ', '');
const signedAmount = (cents: number) => (cents > 0 ? `+${amount(cents)}` : amount(cents));

/** Differences: amber when cash is missing or extra, plain when it matches. */
function Difference({ cents, plain = false }: { cents: number; plain?: boolean }) {
  const text = plain ? signedAmount(cents) : cents > 0 ? `+${formatLkr(cents)}` : formatLkr(cents);
  return <span className={cents === 0 ? '' : 'font-semibold text-warn'}>{text}</span>;
}

/** COD reconciliation (wireframe §4): expected cash against collected cash for delivered orders. */
export default function ReconciliationPage() {
  const today = todayLocal();
  const [from, setFrom] = useState(paymentsSource.isSample ? SAMPLE_FROM : today);
  const [to, setTo] = useState(paymentsSource.isSample ? SAMPLE_TO : today);
  const [riderId, setRiderId] = useState('');
  const [state, setState] = useState('');
  const [open, setOpen] = useState<{ kind: 'correct' | 'history'; row: AdminPaymentRowDto } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Load the whole period and filter here, so the rider list and totals always come from the same rows.
  const query = adminPaymentsQuerySchema.safeParse({ from, to });
  const payments = useAdminQuery(query.success ? `payments:${from}:${to}` : null, token => paymentsSource.list(token, { from, to }));

  const all = query.success ? payments.data : null;
  const riders = all ? cashTotalsByRider(all) : [];
  const forRider = all?.filter(r => !riderId || r.riderId === riderId) ?? [];
  const rows = forRider.filter(r => !state || r.state === state);
  const totals = cashTotals(forRider);
  const needAttention = forRider.filter(r => r.state === 'mismatch' || r.state === 'unpaid').length;

  const finish = (text: string) => {
    setOpen(null);
    setMessage(text);
    payments.reload();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Reconciliation" subtitle="Cash on delivery: what riders should have collected and what they recorded.">
        {payments.stale && <StaleNotice />}
      </PageHeader>

      {paymentsSource.isSample && <SampleDataBanner note="Remove NEXT_PUBLIC_PAYMENTS_SOURCE=fixture to see live payments. Corrections here are not saved." />}

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-label text-ink-soft">
          From
          <TextInput type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-1.5 text-label text-ink-soft">
          To
          <TextInput type="date" value={to} min={from} max={today} onChange={e => setTo(e.target.value)} />
        </label>
        <Select
          label="Rider"
          value={riderId}
          onChange={setRiderId}
          options={[
            { value: '', label: 'All' },
            ...riders.filter(r => r.riderId).map(r => ({ value: r.riderId!, label: r.riderName ?? r.riderId! })),
            // Keep a chosen rider selectable when the new dates have none of their deliveries.
            ...(riderId && !riders.some(r => r.riderId === riderId) ? [{ value: riderId, label: 'Selected rider' }] : []),
          ]}
        />
        <Select
          label="State"
          value={state}
          onChange={setState}
          options={[{ value: '', label: 'All' }, ...RECONCILIATION_STATES.map(s => ({ value: s, label: STATE_LABELS[s] }))]}
        />
      </div>

      {!query.success && (
        <div role="alert" className="px-4 py-2.5 rounded-xl bg-danger-container text-on-danger-container text-label">
          {query.error.issues[0]?.message ?? 'Invalid range'}
        </div>
      )}
      {payments.error && <ErrorState error={payments.error} onRetry={payments.reload} what="payments" />}
      {message && (
        <div role="status" className="px-4 py-2.5 rounded-xl bg-secondary-container text-on-secondary-container text-label">
          {message}
        </div>
      )}

      {query.success && (all || !payments.error) && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {!all ? (
              Array.from({ length: 4 }, (_, i) => <KpiSkeleton key={i} />)
            ) : (
              <>
                <Kpi label="Expected" icon="orders" value={formatLkr(totals.expected)} hint={`${totals.deliveries} delivered order(s)`} />
                <Kpi label="Collected (net)" icon="cash" value={formatLkr(totals.netCollected)} hint="after corrections" />
                <Kpi
                  label="Difference"
                  icon="chart"
                  value={formatLkr(totals.difference)}
                  tone={totals.difference === 0 ? 'good' : 'warn'}
                  hint={totals.difference === 0 ? '✓ totals match' : totals.difference < 0 ? 'cash missing' : 'extra cash'}
                />
                <Kpi
                  label="Need attention"
                  icon="alert"
                  value={needAttention}
                  tone={needAttention === 0 ? 'good' : 'warn'}
                  hint={needAttention === 0 ? '✓ nothing to check' : 'mismatch or unpaid'}
                />
              </>
            )}
          </div>

          <Card title="Delivered orders (amounts in LKR)">
            {!all ? (
              <SkeletonRows rows={5} />
            ) : rows.length === 0 ? (
              <EmptyState>No delivered orders match these filters</EmptyState>
            ) : (
              <Table head={['Order', 'Expected', 'Collected', 'Corrections', 'Net', 'Diff.', 'State', '']} right={[1, 2, 3, 4, 5]}>
                {rows.map(r => {
                  const corrections = r.netCollected - (r.collected ?? 0);
                  return (
                    <tr key={r.orderId}>
                      <Td>
                        <div className="font-semibold text-ink">{r.orderNo}</div>
                        <div className="text-xs text-outline">{r.riderName ?? 'Unknown rider'} · {formatDateTime(r.deliveredAt)}</div>
                      </Td>
                      <Td className="tabular-nums text-right">{amount(r.expected)}</Td>
                      <Td className="tabular-nums text-right">{r.collected === null ? '–' : amount(r.collected)}</Td>
                      <Td className="tabular-nums text-right">
                        {r.corrections.length === 0 ? '–' : signedAmount(corrections)}
                      </Td>
                      <Td className="tabular-nums text-right">{amount(r.netCollected)}</Td>
                      <Td className="tabular-nums text-right">
                        <Difference cents={r.netCollected - r.expected} plain />
                      </Td>
                      <Td>
                        <Badge tone={STATE_TONES[r.state]}>{STATE_LABELS[r.state]}</Badge>
                      </Td>
                      <Td className="text-right">
                        <div className="flex justify-end gap-1">
                          {r.corrections.length > 0 && (
                            <Button variant="ghost" aria-label={`Payment history for ${r.orderNo}`} onClick={() => setOpen({ kind: 'history', row: r })}>
                              History
                            </Button>
                          )}
                          {/* A correction changes a recorded collection, so there must be one. */}
                          {r.collected !== null && (
                            <Button
                              aria-label={`Correct payment for ${r.orderNo}`}
                              disabled={!paymentsSource.canCorrect}
                              onClick={() => {
                                setMessage(null);
                                setOpen({ kind: 'correct', row: r });
                              }}
                            >
                              Correct
                            </Button>
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </Table>
            )}
            {!paymentsSource.canCorrect && rows.length > 0 && (
              <p className="text-label text-outline">Correcting a payment is not available yet. The backend for this is not ready.</p>
            )}
          </Card>

          <Card title="Cash per rider">
            {!all ? (
              <SkeletonRows rows={2} />
            ) : riders.length === 0 ? (
              <EmptyState>No deliveries in this period</EmptyState>
            ) : (
              <Table head={['Rider', 'Deliveries', 'Expected', 'Collected (net)', 'Difference']} right={[1, 2, 3, 4]}>
                {riders
                  .filter(r => !riderId || r.riderId === riderId)
                  .map(r => (
                    <tr key={r.riderId ?? 'none'}>
                      <Td className="font-semibold text-ink">{r.riderName ?? 'Unknown'}</Td>
                      <Td className="tabular-nums text-right">{r.deliveries}</Td>
                      <Td className="tabular-nums text-right">{formatLkr(r.expected)}</Td>
                      <Td className="tabular-nums text-right">{formatLkr(r.netCollected)}</Td>
                      <Td className="tabular-nums text-right">
                        <Difference cents={r.difference} />
                      </Td>
                    </tr>
                  ))}
              </Table>
            )}
          </Card>
        </>
      )}

      {open?.kind === 'correct' && (
        <CorrectionDialog
          row={open.row}
          onClose={() => setOpen(null)}
          onSaved={() => finish(`Correction added to ${open.row.orderNo}.`)}
          onConflict={() => finish(`${open.row.orderNo} changed since you opened it. The latest amounts have been loaded; please check them again.`)}
        />
      )}
      {open?.kind === 'history' && <CorrectionHistoryDialog row={open.row} onClose={() => setOpen(null)} />}
    </div>
  );
}
