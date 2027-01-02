import { AdminPaymentRowDto, PaymentCorrectionDto, netCollectedCents, reconciliationState } from '@unideliver/shared';

/** SAMPLE DATA ONLY, based on wireframe §4. Shown only with NEXT_PUBLIC_PAYMENTS_SOURCE=fixture. */

export const SAMPLE_FROM = '2026-12-06';
export const SAMPLE_TO = '2026-12-07';

const lk = (s: string) => new Date(`${s}:00+05:30`).toISOString();

function row(
  orderNo: string,
  [riderId, riderName]: [string, string],
  deliveredAt: string,
  expected: number,
  collected: number | null,
  corrections: PaymentCorrectionDto[] = [],
): AdminPaymentRowDto {
  return {
    orderId: `sample-${orderNo}`,
    orderNo,
    riderId,
    riderName,
    deliveredAt: lk(deliveredAt),
    expected,
    collected,
    corrections,
    netCollected: netCollectedCents(collected, corrections),
    state: reconciliationState(expected, collected, corrections),
  };
}

const KASUN: [string, string] = ['sample-rider-1', 'Kasun'];
const NIMAL: [string, string] = ['sample-rider-2', 'Nimal'];

export const SAMPLE_PAYMENTS: AdminPaymentRowDto[] = [
  row('UD-20261207-0012', NIMAL, '2026-12-07T13:40', 90000, 90000),
  row('UD-20261207-0011', KASUN, '2026-12-07T12:48', 135000, null),
  row('UD-20261206-0025', NIMAL, '2026-12-06T20:15', 90000, 85000),
  row('UD-20261206-0024', KASUN, '2026-12-06T19:32', 135000, 135000),
  row('UD-20261206-0021', KASUN, '2026-12-06T13:05', 50000, 45000, [
    {
      id: 'sample-correction-1',
      amount: 5000,
      reason: 'Rider typed 450.00 instead of 500.00; cash counted with rider.',
      byUserId: 'sample-admin',
      at: lk('2026-12-06T21:10'),
    },
  ]),
];
