import type { AdminPaymentRowDto, CreatePaymentCorrectionInput, ReconciliationState } from '../schemas/payment.schema';

/** Cash reconciliation arithmetic (SHA-1 operations §3). All amounts are integer LKR cents. */

export function netCollectedCents(collected: number | null, corrections: readonly { amount: number }[]): number {
  return corrections.reduce((sum, c) => sum + c.amount, collected ?? 0);
}

/** A wrong total is always a mismatch, even after a correction. A fully reversed collection is unpaid. */
export function reconciliationState(
  expected: number,
  collected: number | null,
  corrections: readonly { amount: number }[],
): ReconciliationState {
  const net = netCollectedCents(collected, corrections);
  if (net === 0 && expected !== 0) return 'unpaid';
  if (net !== expected) return 'mismatch';
  return corrections.length > 0 ? 'corrected' : 'ok';
}

/** The signed amount a correction adds to `net`. */
export function correctionAmountCents(net: number, input: Pick<CreatePaymentCorrectionInput, 'type'> & { amount?: number }): number {
  return input.type === 'reverse' ? 0 - net : input.amount ?? 0;
}

export interface CashTotals {
  deliveries: number;
  expected: number;
  netCollected: number;
  /** netCollected − expected; negative means cash is missing. */
  difference: number;
}

export interface RiderCashTotals extends CashTotals {
  riderId: string | null;
  riderName: string | null;
}

export function cashTotals(rows: readonly Pick<AdminPaymentRowDto, 'expected' | 'netCollected'>[]): CashTotals {
  const expected = rows.reduce((sum, r) => sum + r.expected, 0);
  const netCollected = rows.reduce((sum, r) => sum + r.netCollected, 0);
  return { deliveries: rows.length, expected, netCollected, difference: netCollected - expected };
}

/** Totals per rider, ordered by name. */
export function cashTotalsByRider(rows: readonly AdminPaymentRowDto[]): RiderCashTotals[] {
  const groups = new Map<string | null, AdminPaymentRowDto[]>();
  for (const row of rows) groups.set(row.riderId, [...(groups.get(row.riderId) ?? []), row]);
  return [...groups.entries()]
    .map(([riderId, group]) => ({ riderId, riderName: group[0]!.riderName, ...cashTotals(group) }))
    .sort((a, b) => (a.riderName ?? '').localeCompare(b.riderName ?? ''));
}

/** "50", "+50.00", "-1,350.5" → signed integer cents, or null when it is not a valid amount. */
export function parseLkrToCents(text: string): number | null {
  const m = /^([+\-−]?)(\d{1,3}(?:,\d{3})+|\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const cents = Number(m[2]!.replace(/,/g, '')) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  return cents !== 0 && m[1] && m[1] !== '+' ? -cents : cents;
}
