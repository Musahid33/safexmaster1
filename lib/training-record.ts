/**
 * "My Training" on the worker portal: one employee's training records, as returned by the
 * portal's lookup endpoint (exact Employee Code, any location of the company in the URL).
 *
 * Kept dependency-free so the test suite can load it directly.
 */

export type TrainingRecord = {
  id: string;
  title: string;
  hours: number;
  venue: string | null;
  trainer: string | null;
  heldOn: string;
  status: 'completed' | 'pending';
};

export type TrainingLookupEmployee = { name: string; empCode: string; designation: string; siteName: string };

export type TrainingLookup = {
  employee: TrainingLookupEmployee | null;
  /** Trainings listed for the employee (completed and pending). */
  total: number;
  /** How many are completed so far. */
  completed: number;
  /** Hours of the completed trainings. */
  hours: number;
  records: TrainingRecord[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_RECORDS = 500;

const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : null;
const optional = (value: unknown, max: number): string | null => text(value, max);

/** A real calendar day in YYYY-MM-DD form (rejects 2026-02-31 and the like). */
function calendarDay(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = DAY.exec(value);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value ? value : null;
}

/** The "how much so far" summary, counted from the records that are actually shown. */
export function summariseTraining(records: readonly TrainingRecord[]) {
  let completed = 0;
  let hours = 0;
  for (const row of records) {
    if (row.status !== 'completed') continue;
    completed += 1;
    hours += row.hours;
  }
  return { total: records.length, completed, hours: Math.round(hours * 100) / 100 };
}

export const EMPTY_TRAINING_LOOKUP: TrainingLookup = { employee: null, total: 0, completed: 0, hours: 0, records: [] };

/**
 * @returns null when the answer is malformed (the screen shows an error, never "no records");
 *          `employee: null` when no employee has that Employee Code.
 */
export function parseTrainingLookup(value: unknown): TrainingLookup | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const payload = value as Record<string, unknown>;
  if (payload.employee === null) return EMPTY_TRAINING_LOOKUP;
  if (!payload.employee || typeof payload.employee !== 'object' || Array.isArray(payload.employee)) return null;

  const employee = payload.employee as Record<string, unknown>;
  const name = text(employee.name, 200);
  const empCode = text(employee.empCode, 80);
  if (!name || !empCode) return null;

  const records: TrainingRecord[] = [];
  const seen = new Set<string>();
  const list = Array.isArray(payload.records) ? payload.records.slice(0, MAX_RECORDS) : [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== 'string' || !UUID.test(row.id) || seen.has(row.id)) continue;
    const title = text(row.title, 200);
    const heldOn = calendarDay(row.heldOn);
    const hours = typeof row.hours === 'number' && Number.isFinite(row.hours) && row.hours >= 0 && row.hours <= 1000
      ? Math.round(row.hours * 100) / 100
      : null;
    const status = row.status === 'completed' || row.status === 'pending' ? row.status : null;
    if (!title || !heldOn || hours === null || !status) continue;
    seen.add(row.id);
    records.push({
      id: row.id, title, hours, venue: optional(row.venue, 200), trainer: optional(row.trainer, 200),
      heldOn, status
    });
  }

  return {
    employee: {
      name, empCode,
      designation: optional(employee.designation, 200) ?? '',
      siteName: optional(employee.siteName, 200) ?? ''
    },
    ...summariseTraining(records),
    records
  };
}
