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
 * Kirisshoban's payment API (GET /admin/payments, POST /admin/payments/:orderId/corrections)
 * does not exist yet, so labelled sample data is the default. Set
 * NEXT_PUBLIC_PAYMENTS_SOURCE=api to use the API once it is merged.
 */
export interface PaymentsSource {
  isSample: boolean;
  list(token: string | null, query: AdminPaymentsQuery): Promise<AdminPaymentRowDto[]>;
  correct(token: string | null, orderId: string, input: CreatePaymentCorrectionInput): Promise<void>;
}

const apiSource: PaymentsSource = {
  isSample: false,
  list(token, query) {
    const params = new URLSearchParams({ from: query.from, to: query.to });
    if (query.riderId) params.set('riderId', query.riderId);
    if (query.state) params.set('state', query.state);
    return adminApiClient<AdminPaymentRowDto[]>(`/admin/payments?${params}`, token);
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

export const paymentsSource: PaymentsSource = process.env.NEXT_PUBLIC_PAYMENTS_SOURCE === 'api' ? apiSource : sampleSource;
