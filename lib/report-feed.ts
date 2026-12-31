import type { ReportStatus, ReportType } from './types';

/**
 * The shared "View Reports" feed: the shape the screen renders, and the two checks on the way
 * to it — the database result on the server, and the server's answer in the browser.
 *
 * Kept dependency-free so the test suite can load it directly.
 */

export type LoggedReport = {
  reference: string;
  type: ReportType;
  category: string | null;
  area: string | null;
  department: string | null;
  severity: string | null;
  occurredAt: string | null;
  filedAt: string;
  status: ReportStatus;
  summary: string;
  description: string;
  immediateAction: string | null;
  reporterName: string | null;
  hasPhoto: boolean;
  photoUrl: string | null;
  /** Which site logged it — the server fills these; used by the location dropdown. */
  siteId?: string;
  siteName?: string;
};

export type ReportFeed = { reports: LoggedReport[]; total: number };
export type StoredFeed = { total: number; reports: Array<{ report: LoggedReport; photoPath: string | null }> };

export const FEED_PAGE_SIZE = 100;
const SUMMARY_CHARS = 140;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The only types the feed may carry, with the prefix of their reference. A Grievance, Speak
 * Up, Suggestion or Feedback row has no entry here and is dropped wherever it turns up.
 */
const FEED_TYPE_PREFIX: Partial<Record<ReportType, string>> = {
  'Near Miss': 'NM',
  Hazard: 'HZ',
  'Safety Observation': 'SO',
  'Unsafe Condition': 'UC',
  'Unsafe Act': 'UA'
};
export const FEED_TYPES = Object.keys(FEED_TYPE_PREFIX) as ReportType[];

const STATUS: Record<string, ReportStatus> = { open: 'Open', in_progress: 'In Progress', closed: 'Closed' };
const STATUS_LABELS: readonly string[] = Object.values(STATUS);

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const instant = (value: unknown): string | null => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);
const count = (value: unknown, least: number): number => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? Math.max(value, least) : least);
const feedType = (value: unknown): ReportType | null => (typeof value === 'string' && Object.hasOwn(FEED_TYPE_PREFIX, value) ? value as ReportType : null);

/** A stable, readable ID for a stored report, e.g. NM-3F2A9C1B. */
export function feedReference(type: ReportType, id: string): string {
  return `${FEED_TYPE_PREFIX[type] ?? 'RP'}-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

/** First line of the description, cut at a word where possible. */
export function feedSummary(description: string): string {
  const line = description.replace(/\s+/g, ' ').trim();
  if (line.length <= SUMMARY_CHARS) return line;
  const cut = line.slice(0, SUMMARY_CHARS);
  const space = cut.lastIndexOf(' ');
  return `${(space > SUMMARY_CHARS / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Checks what `get_public_report_feed` returned before any of it leaves the server.
 *
 * Returns null unless the result belongs to the expected company. A row is dropped if it is
 * not a safety type or was filed at a site the portal does not list — the database already
 * enforces both; this is the second lock. The photo path is kept apart from the report so it
 * can be signed and never sent as is.
 */
export function parseStoredFeed(value: unknown, expectedCompanyId: string, siteIds: readonly string[]): StoredFeed | null {
  if (!value || typeof value !== 'object') return null;
  const result = value as Record<string, unknown>;
  if (result.companyId !== expectedCompanyId || !Array.isArray(result.reports)) return null;
  const reports: StoredFeed['reports'] = [];
  for (const entry of result.reports.slice(0, FEED_PAGE_SIZE)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const type = feedType(row.type);
    const description = text(row.description);
    const filedAt = instant(row.createdAt);
    const status = typeof row.status === 'string' ? STATUS[row.status] : undefined;
    if (!type || !description || !filedAt || !status) continue;
    if (typeof row.id !== 'string' || !UUID.test(row.id)) continue;
    if (typeof row.siteId !== 'string' || !siteIds.includes(row.siteId)) continue;
    const photoPath = text(row.photoPath);
    // A photo path outside the company's own folder is never signed.
    const ownPhoto = photoPath && photoPath.startsWith(`${expectedCompanyId}/`) && !photoPath.includes('..') ? photoPath : null;
    reports.push({
      photoPath: ownPhoto,
      report: {
        reference: feedReference(type, row.id),
        type,
        category: text(row.category),
        area: text(row.area),
        department: text(row.department),
        severity: text(row.severity),
        occurredAt: instant(row.incidentAt),
        filedAt,
        status,
        summary: feedSummary(description),
        description,
        immediateAction: text(row.immediateAction),
        reporterName: text(row.reporterName),
        hasPhoto: Boolean(ownPhoto),
        photoUrl: null,
        siteId: row.siteId,
        siteName: text(row.siteName) ?? undefined
      }
    });
  }
  return { total: count(result.total, reports.length), reports };
}

/**
 * Checks the server's answer in the browser. A malformed answer is an error (null), not an
 * empty list, so the screen never says "no reports" when it simply could not read them.
 */
export function parseReportFeed(value: unknown, siteIds: readonly string[]): ReportFeed | null {
  if (!value || typeof value !== 'object') return null;
  const result = value as Record<string, unknown>;
  if (!Array.isArray(result.reports)) return null;
  const reports: LoggedReport[] = [];
  for (const entry of result.reports.slice(0, FEED_PAGE_SIZE)) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Record<string, unknown>;
    const type = feedType(row.type);
    const reference = text(row.reference);
    const description = text(row.description);
    const filedAt = instant(row.filedAt);
    if (!type || !reference || !description || !filedAt) continue;
    if (typeof row.status !== 'string' || !STATUS_LABELS.includes(row.status)) continue;
    if (typeof row.siteId !== 'string' || !siteIds.includes(row.siteId)) continue;
    const photoUrl = typeof row.photoUrl === 'string' && row.photoUrl.startsWith('https://') ? row.photoUrl : null;
    reports.push({
      reference,
      type,
      category: text(row.category),
      area: text(row.area),
      department: text(row.department),
      severity: text(row.severity),
      occurredAt: instant(row.occurredAt),
      filedAt,
      status: row.status as ReportStatus,
      summary: text(row.summary) ?? feedSummary(description),
      description,
      immediateAction: text(row.immediateAction),
      reporterName: text(row.reporterName),
      hasPhoto: row.hasPhoto === true,
      photoUrl,
      siteId: row.siteId,
      siteName: text(row.siteName) ?? undefined
    });
  }
  return { reports, total: count(result.total, reports.length) };
}
