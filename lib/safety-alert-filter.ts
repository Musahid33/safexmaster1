/**
 * Date and category filtering for the Safety Alerts list.
 *
 * Alerts are compared in the portal's own time zone (Asia/Kolkata), so a month or date range
 * always matches the date the worker sees on the card. Kept dependency-free so the test suite
 * can load it directly.
 */

export type SafetyAlertDateFilter =
  | { mode: 'all' }
  | { mode: 'month'; month: string }
  | { mode: 'range'; from: string; to: string };

const APP_TIME_ZONE = 'Asia/Kolkata';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The calendar day and month of an ISO timestamp in the portal's time zone. */
export function alertCalendarDate(value: string): { day: string; month: string } | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value;
  const year = part('year');
  const month = part('month');
  const day = part('day');
  if (!year || !month || !day) return null;
  return { day: `${year}-${month}-${day}`, month: `${year}-${month}` };
}

/** Current calendar month in the portal's time zone, as `YYYY-MM` for the month input. */
export function currentAlertMonth(now = new Date()): string {
  return alertCalendarDate(now.toISOString())?.month ?? '';
}

/** Filter by category and date, newest first. An empty date control does not restrict results. */
export function filterSafetyAlerts<T extends { date: string; category: string }>(
  alerts: readonly T[],
  category: string,
  dateFilter: SafetyAlertDateFilter
): T[] {
  const month = dateFilter.mode === 'month' && MONTH.test(dateFilter.month) ? dateFilter.month : '';
  const from = dateFilter.mode === 'range' && DAY.test(dateFilter.from) ? dateFilter.from : '';
  const to = dateFilter.mode === 'range' && DAY.test(dateFilter.to) ? dateFilter.to : '';
  const result: T[] = [];
  for (const alert of alerts) {
    if (category !== 'All' && alert.category !== category) continue;
    const calendar = alertCalendarDate(alert.date);
    if (!calendar) continue;
    if (month && calendar.month !== month) continue;
    if (from && calendar.day < from) continue;
    if (to && calendar.day > to) continue;
    result.push(alert);
  }
  return result.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}
