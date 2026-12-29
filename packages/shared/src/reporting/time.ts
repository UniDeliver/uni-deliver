/**
 * Service timezone and report-day boundaries (SHA-1 report metrics §1).
 *
 * Asia/Colombo is UTC+05:30 all year (no daylight saving), so a fixed offset is exact
 * and avoids depending on the runtime's timezone database.
 */

export const SERVICE_TIMEZONE = 'Asia/Colombo';
export const SERVICE_UTC_OFFSET_MINUTES = 330;
export const REPORT_MAX_RANGE_DAYS = 92;

const DAY_MS = 24 * 60 * 60 * 1000;
const OFFSET_MS = SERVICE_UTC_OFFSET_MINUTES * 60 * 1000;
const LOCAL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written as YYYY-MM-DD. */
export function isLocalDate(value: string): boolean {
  const m = LOCAL_DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d;
}

/** UTC instant at which local day `date` (YYYY-MM-DD, Asia/Colombo) starts. */
export function localDayStartUtc(date: string): Date {
  if (!isLocalDate(date)) throw new RangeError(`Invalid local date: ${date}`);
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, d) - OFFSET_MS);
}

/**
 * Half-open UTC interval `[start, end)` covering local dates `from`..`to` inclusive.
 * Example: 2026-12-07 → [2026-12-06T18:30:00Z, 2026-12-07T18:30:00Z).
 */
export function localRangeUtc(from: string, to: string): { start: Date; end: Date } {
  const start = localDayStartUtc(from);
  const end = new Date(localDayStartUtc(to).getTime() + DAY_MS);
  if (end <= start) throw new RangeError('`from` must not be after `to`');
  return { start, end };
}

/** Local calendar date (YYYY-MM-DD, Asia/Colombo) of an instant. */
export function toLocalDate(instant: Date | string | number): string {
  const shifted = new Date(new Date(instant).getTime() + OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

/** Local hour of the day (0–23, Asia/Colombo) of an instant. */
export function toLocalHour(instant: Date | string | number): number {
  return new Date(new Date(instant).getTime() + OFFSET_MS).getUTCHours();
}

/** Every local date from `from` to `to` inclusive. */
export function eachLocalDate(from: string, to: string): string[] {
  const { start, end } = localRangeUtc(from, to);
  const out: string[] = [];
  for (let t = start.getTime(); t < end.getTime(); t += DAY_MS) out.push(toLocalDate(t));
  return out;
}

/** Number of local days in `from`..`to` inclusive. */
export function localRangeDays(from: string, to: string): number {
  const { start, end } = localRangeUtc(from, to);
  return Math.round((end.getTime() - start.getTime()) / DAY_MS);
}

/** Integer LKR cents → "LKR 1,234.00". Formatting happens only in the UI (SHA-1 §1). */
export function formatLkr(cents: number): string {
  const sign = cents < 0 ? '−' : '';
  const abs = Math.abs(Math.round(cents));
  const rupees = Math.floor(abs / 100).toLocaleString('en-US');
  const minor = String(abs % 100).padStart(2, '0');
  return `${sign}LKR ${rupees}.${minor}`;
}
