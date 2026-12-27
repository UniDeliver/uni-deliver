import { ReportExportTable, ReportSummary, ReportSummaryResponse } from '@unideliver/shared';

type Cell = string | number | null;

/**
 * One CSV cell. A text value that starts like a formula gets a leading apostrophe, so a
 * spreadsheet shows a rider called "=1+1" as text instead of running it.
 */
function cell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Cents → a plain number of rupees, so spreadsheets can add it up. */
const rupees = (cents: number) => Number((cents / 100).toFixed(2));
const percent = (ratio: number | null) => (ratio === null ? null : Math.round(ratio * 1000) / 10);
const minutes = (value: number | null) => (value === null ? null : Math.round(value));

const DAILY_HEAD = [
  'Date', 'Placed', 'Delivered', 'Cancelled', 'Food value (LKR)', 'Delivery fees (LKR)', 'COD collected net (LKR)',
  'COD difference (LKR)', 'Median delivery (min)', 'On time (%)',
];

function dailyRow(label: string, d: ReportSummary): Cell[] {
  return [
    label, d.volume.placed, d.volume.delivered, d.volume.cancelled, rupees(d.money.grossFoodValue), rupees(d.money.deliveryFees),
    rupees(d.money.codCollected), rupees(d.reconciliation.difference), minutes(d.performance.deliveryMinutes.median),
    percent(d.performance.onTimeRate),
  ];
}

const RIDER_HEAD = ['Rider', 'Delivered', 'Median delivery (min)', 'On time (%)', 'Fees earned (LKR)'];

/** The report tables as CSV rows. No customer data is included (SHA-1 operations §4). */
export function reportCsv(report: ReportSummaryResponse, table: ReportExportTable): string {
  const rows: Cell[][] =
    table === 'riders'
      ? [
          RIDER_HEAD,
          ...report.summary.riders.map(r => [
            r.riderName ?? r.riderId, r.delivered, minutes(r.medianDeliveryMinutes), percent(r.onTimeRate), rupees(r.riderShare),
          ]),
        ]
      : [DAILY_HEAD, ...report.daily.map(d => dailyRow(d.from, d)), dailyRow('Total', report.summary)];
  // The byte order mark makes Excel read the file as UTF-8 (Sinhala and Tamil names).
  return `\uFEFF${rows.map(r => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
