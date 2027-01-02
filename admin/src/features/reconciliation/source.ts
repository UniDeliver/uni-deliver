import {
  AdminPaymentRowDto,
  AdminPaymentsQuery,
  CreatePaymentCorrectionInput,
  correctionAmountCents,
  localRangeUtc,
  netCollectedCents,
  reconciliationState,
} from '@unideliver/shared';
import { AdminApiError, adminApiClient } from '../../lib/api';
import { SAMPLE_PAYMENTS } from './fixtures';

/**
 * Where the reconciliation screen reads from and sends corrections to.
 *
 * Payments come from Kirisshoban's GET /admin/payments. Set NEXT_PUBLIC_PAYMENTS_SOURCE=fixture
 * to show labelled sample data instead.
 */

/**
 * Set to true once POST /admin/payments/:orderId/corrections (Kirisshoban, KIR-3) is in `develop`.
 */
const CORRECTIONS_ENDPOINT_LIVE = false;

export interface PaymentsSource {
  isSample: boolean;
  canCorrect: boolean;
  list(token: string | null, query: AdminPaymentsQuery): Promise<AdminPaymentRowDto[]>;
  correct(token: string | null, orderId: string, input: CreatePaymentCorrectionInput): Promise<void>;
}

const apiSource: PaymentsSource = {
  isSample: false,
  canCorrect: CORRECTIONS_ENDPOINT_LIVE,
  async list(token, query) {
    const params = new URLSearchParams({ from: query.from, to: query.to });
    if (query.riderId) params.set('riderId', query.riderId);
    if (query.state) params.set('state', query.state);
    const { items } = await adminApiClient<{ items: AdminPaymentRowDto[] }>(`/admin/payments?${params}`, token);
    return items;
  },
  async correct(token, orderId, input) {
    await adminApiClient<unknown>(`/admin/payments/${encodeURIComponent(orderId)}/corrections`, token, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
};

/** Sample corrections live in memory only and disappear when the page is reloaded. */
let sampleRows = SAMPLE_PAYMENTS;

const sampleSource: PaymentsSource = {
  isSample: true,
  canCorrect: true,
  async list(_token, query) {
    const { start, end } = localRangeUtc(query.from, query.to);
    return sampleRows.filter(r => {
      const at = new Date(r.deliveredAt);
      return at >= start && at < end && (!query.riderId || r.riderId === query.riderId) && (!query.state || r.state === query.state);
    });
  },
  async correct(_token, orderId, input) {
    const current = sampleRows.find(r => r.orderId === orderId);
    if (!current) throw new AdminApiError('Payment not found', 'NOT_FOUND', 404);
    if (current.netCollected !== input.expectedNetCollected) {
      throw new AdminApiError('This payment changed since you opened it', 'PAYMENT_STALE', 409);
    }
    const corrections = [
      ...current.corrections,
      {
        id: `sample-correction-${orderId}-${current.corrections.length + 1}`,
        amount: correctionAmountCents(current.netCollected, input),
        reason: input.reason,
        byUserId: 'sample-admin',
        at: new Date().toISOString(),
      },
    ];
    const updated: AdminPaymentRowDto = {
      ...current,
      corrections,
      netCollected: netCollectedCents(current.collected, corrections),
      state: reconciliationState(current.expected, current.collected, corrections),
    };
    sampleRows = sampleRows.map(r => (r.orderId === orderId ? updated : r));
  },
};

export const paymentsSource: PaymentsSource = process.env.NEXT_PUBLIC_PAYMENTS_SOURCE === 'fixture' ? sampleSource : apiSource;
