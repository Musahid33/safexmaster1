import type { EmployeeDirectory } from './employee-directory';
import type { ReportEnvelope, ReportTransport } from './report-pipeline';
import type { ReportFeed } from './report-feed';
import type { TrainingLookup } from './training-record';
import type { Employee } from './types';

/**
 * Browser side of a company portal's server endpoints. Both are addressed by the company slug
 * from the URL; the server resolves the company from it and trusts nothing else.
 *
 * Kept dependency-free so the test suite can load it directly.
 */

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
type Fetch = typeof fetch;

function endpoint(slug: string, name: 'employees' | 'reports' | 'training'): string {
  if (!SLUG.test(slug) || slug.length > 100) throw new Error('Invalid company.');
  return `/api/portal/${slug}/${name}`;
}

/** Accept only well-formed directory rows; a malformed response yields no matches. */
function parseEmployees(value: unknown): Employee[] {
  const list = value && typeof value === 'object' ? (value as { employees?: unknown }).employees : null;
  if (!Array.isArray(list)) return [];
  const out: Employee[] = [];
  for (const entry of list.slice(0, 20)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== 'string' || typeof row.empNo !== 'string' || typeof row.name !== 'string' || typeof row.siteId !== 'string') continue;
    if (!row.id || !row.empNo.trim() || !row.name.trim()) continue;
    out.push({ id: row.id, empNo: row.empNo, name: row.name, designation: typeof row.designation === 'string' ? row.designation : '', siteId: row.siteId, active: true });
  }
  return out;
}

/** The company's employee lookup, used by the report form and the profile search. */
export function createPortalDirectory(slug: string, fetcher: Fetch = fetch): EmployeeDirectory {
  const url = endpoint(slug, 'employees');
  async function lookup(params: Record<string, string>, signal?: AbortSignal): Promise<Employee[]> {
    const response = await fetcher(`${url}?${new URLSearchParams(params)}`, { signal, cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('The employee directory is unavailable right now.');
    return parseEmployees(await response.json());
  }
  return {
    mode: 'master',
    minQueryLength: 2,
    search: (siteId, query, signal) => lookup({ site: siteId, q: query.trim() }, signal),
    async findByEmployeeNo(siteId, employeeNo, signal) {
      const matches = await lookup(siteId ? { site: siteId, no: employeeNo.trim() } : { no: employeeNo.trim() }, signal);
      return matches[0] ?? null;
    }
  };
}

export type ReportFeedLoader = (siteId: string, offset: number) => Promise<ReportFeed>;

/**
 * Reads the company's shared safety feed for View Reports. `siteId` '' means every location.
 * `parse` checks the answer (see `parseReportFeed`). Throws when the feed cannot be read, so
 * the screen shows an error rather than "no reports".
 */
export function createPortalReportFeed(slug: string, parse: (value: unknown) => ReportFeed | null, fetcher: Fetch = fetch): ReportFeedLoader {
  const url = endpoint(slug, 'reports');
  return async (siteId, offset) => {
    const params = new URLSearchParams({ offset: String(offset) });
    if (siteId) params.set('site', siteId);
    const response = await fetcher(`${url}?${params}`, { cache: 'no-store', headers: { Accept: 'application/json' } });
    const feed = response.ok ? parse(await response.json()) : null;
    if (!feed) throw new Error('Reports could not be loaded.');
    return feed;
  };
}

export type TrainingLookupLoader = (employeeCode: string) => Promise<TrainingLookup>;

/**
 * "My Training": looks up one employee by exact Employee Code, at any location of the company
 * in the URL. `parse` checks the answer (see `parseTrainingLookup`). Throws when the lookup
 * cannot be read, so the screen shows an error rather than "no records".
 */
export function createPortalTrainingLookup(slug: string, parse: (value: unknown) => TrainingLookup | null, fetcher: Fetch = fetch): TrainingLookupLoader {
  const url = endpoint(slug, 'training');
  return async (employeeCode) => {
    const code = employeeCode.trim();
    if (!code) throw new Error('Enter an Employee Code.');
    const response = await fetcher(`${url}?no=${encodeURIComponent(code)}`, { cache: 'no-store', headers: { Accept: 'application/json' } });
    const result = response.ok ? parse(await response.json()) : null;
    if (!result) throw new Error('Training records could not be loaded.');
    return result;
  };
}

/**
 * Sends one report envelope. The photo travels as its own form part, never inside the JSON.
 * Resolves with the server's acknowledgement; `createReportSender` decides from it whether
 * the device may drop its copy. A rejected request resolves too (as not accepted) so the
 * report simply stays queued.
 */
export function createPortalTransport(slug: string, fetcher: Fetch = fetch): ReportTransport {
  const url = endpoint(slug, 'reports');
  return async (envelope: ReportEnvelope) => {
    const { attachment, ...fields } = envelope;
    const form = new FormData();
    form.set('envelope', JSON.stringify(fields));
    if (attachment) form.set('photo', attachment, 'photo');
    const response = await fetcher(url, { method: 'POST', body: form, cache: 'no-store', headers: { Accept: 'application/json' } });
    try { return await response.json(); } catch { return null; }
  };
}
