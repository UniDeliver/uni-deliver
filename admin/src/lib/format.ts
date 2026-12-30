import { SERVICE_TIMEZONE, formatLkr, toLocalDate } from '@unideliver/shared';

export { formatLkr };

const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: SERVICE_TIMEZONE, hour: '2-digit', minute: '2-digit' });
const clockFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: SERVICE_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const dateFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: SERVICE_TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: SERVICE_TIMEZONE,
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** "19:30" in Asia/Colombo. */
export const formatTime = (iso: string | Date) => timeFmt.format(new Date(iso));
/** "19:30:05" in Asia/Colombo. */
export const formatClock = (at: number) => clockFmt.format(at);
/** "Mon, 7 Dec 2026" in Asia/Colombo. */
export const formatDate = (iso: string | Date) => dateFmt.format(new Date(iso));
/** "7 Dec, 19:30" in Asia/Colombo. */
export const formatDateTime = (iso: string | Date) => dateTimeFmt.format(new Date(iso));
/** "Mon, 7 Dec 2026" for a YYYY-MM-DD local date. */
export const formatLocalDate = (date: string) => formatDate(`${date}T12:00:00+05:30`);

/** Today's date in the service timezone, YYYY-MM-DD. */
export const todayLocal = () => toLocalDate(new Date());

/** Local date `days` before `date`. */
export function shiftLocalDate(date: string, days: number): string {
  return toLocalDate(new Date(`${date}T12:00:00+05:30`).getTime() + days * 86_400_000);
}

export function formatPercent(ratio: number | null): string {
  return ratio === null ? '–' : `${Math.round(ratio * 1000) / 10}%`;
}

export function formatMinutes(min: number | null): string {
  return min === null ? '–' : `${Math.round(min)} min`;
}

export function minutesSince(iso: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
}

export function formatAge(iso: string, now: number = Date.now()): string {
  const m = minutesSince(iso, now);
  if (m < 60) return `${m} min`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} h`;
  return `${Math.floor(m / 1440)} d`;
}

/** "out_for_delivery" → "Out for delivery". */
export function humanize(value: string): string {
  const s = value.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
