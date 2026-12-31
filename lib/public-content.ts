/**
 * Published content for one company's portal, as returned by `get_public_portal_content`.
 *
 * The master UI is identical for every company; only this payload differs. Parsing is strict
 * about the tenant (a payload for another company is rejected outright) and lenient about
 * rows: one malformed entry is dropped instead of blanking the whole portal.
 *
 * Kept dependency-free so the test suite can load it directly.
 */

export type PublicEvent = { id: string; siteId: string | null; siteName: string | null; title: string; description: string | null; startsAt: string };
export type PublicCircular = { id: string; siteId: string | null; kind: 'circular' | 'notice'; title: string; body: string | null; attachmentUrl: string | null; publishedAt: string };
export type PublicDocument = {
  id: string; siteId: string | null; categoryKey: string; title: string; summary: string | null;
  documentCode: string | null; documentType: string; policyKind: string | null; revision: string | null; department: string | null;
  section: string | null; effectiveDate: string | null; validUpto: string | null; publishedAt: string | null;
  externalUrl: string | null;
};
export type PublicReward = { id: string; siteId: string | null; title: string; description: string | null; recipientName: string | null; designation?: string | null; imageUrl?: string | null; createdAt: string };
/** Training material is company-wide: `siteId` is always null and never narrows it to a site. */
export type PublicTraining = {
  id: string; siteId: string | null; title: string; contentType: string | null;
  kind: 'video' | 'module'; format: 'ppt' | 'pdf' | 'doc' | 'image' | 'html' | null;
  resourceUrl: string | null; description: string | null;
};
const TRAINING_FORMATS = ['ppt', 'pdf', 'doc', 'image', 'html'] as const;
export type PublicAlert = {
  id: string; siteId: string | null; siteName: string | null; categoryKey: string; title: string; occurredAt: string;
  area: string | null; description: string; rootCause: string | null;
  immediateActions: string[]; correctiveActions: string[]; lessonsLearned: string[];
};
export type PublicLifeSavingRule = { siteId: string | null; title: string; text: string };

export type PublicContent = {
  events: PublicEvent[];
  circulars: PublicCircular[];
  documents: PublicDocument[];
  rewards: PublicReward[];
  training: PublicTraining[];
  alerts: PublicAlert[];
  lifeSavingRules: PublicLifeSavingRule[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ROWS = 500;

type Row = Record<string, unknown>;

const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
/** A required, non-blank string within its length limit. */
const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : null;
/** An optional string: absent, blank or oversized values all read as "not provided". */
const optional = (value: unknown, max: number): string | null => text(value, max);
const instant = (value: unknown): string | null =>
  typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value)) ? value : null;
const day = (value: unknown): string | null =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
/** Only HTTPS links leave the server; anything else is treated as no link at all. */
function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2000) return null;
  try { const url = new URL(value.trim()); return url.protocol === 'https:' ? url.href : null; } catch { return null; }
}
function lines(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => text(entry, 2000)).filter((entry): entry is string => entry !== null).slice(0, 50);
}

/**
 * A row's site tag. `undefined` means the row is malformed and must be dropped; `null` means
 * company-wide. A tag that is not one of this company's published sites also drops the row,
 * so content can never surface under a site the portal does not list.
 */
function siteTag(value: unknown, siteIds: ReadonlySet<string>): string | null | undefined {
  if (value === null || value === undefined) return null;
  return isUuid(value) && siteIds.has(value) ? value : undefined;
}

function rows<T>(value: unknown, parse: (row: Row) => T | null, maxRows = MAX_ROWS): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  const seen = new Set<string>();
  for (const entry of value.slice(0, maxRows)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const row = entry as Row;
    if ('id' in row) {
      if (!isUuid(row.id) || seen.has(row.id)) continue;
      seen.add(row.id);
    }
    const parsed = parse(row);
    if (parsed) out.push(parsed);
  }
  return out;
}

export const EMPTY_PUBLIC_CONTENT: PublicContent = { events: [], circulars: [], documents: [], rewards: [], training: [], alerts: [], lifeSavingRules: [] };

/**
 * @param expectedCompanyId the company the portal page already resolved from the URL
 * @param siteIds that company's published site ids
 * @returns null when the payload is missing or belongs to a different company
 */
export function parsePublicContent(value: unknown, expectedCompanyId: string, expectedSlug: string, siteIds: readonly string[]): PublicContent | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const payload = value as Row;
  if (!isUuid(expectedCompanyId) || payload.companyId !== expectedCompanyId || payload.companySlug !== expectedSlug) return null;
  const sites = new Set(siteIds);

  return {
    events: rows<PublicEvent>(payload.events, (row) => {
      const siteId = siteTag(row.siteId, sites);
      const title = text(row.title, 300);
      const startsAt = instant(row.startsAt);
      if (siteId === undefined || !title || !startsAt) return null;
      return { id: row.id as string, siteId, siteName: optional(row.siteName, 200), title, description: optional(row.description, 4000), startsAt };
    }),
    circulars: rows<PublicCircular>(payload.circulars, (row) => {
      const siteId = siteTag(row.siteId, sites);
      const title = text(row.title, 300);
      const publishedAt = instant(row.publishedAt);
      if (siteId === undefined || !title || !publishedAt || (row.kind !== 'circular' && row.kind !== 'notice')) return null;
      return { id: row.id as string, siteId, kind: row.kind, title, body: optional(row.body, 8000), attachmentUrl: httpsUrl(row.attachmentUrl), publishedAt };
    }),
    documents: rows<PublicDocument>(payload.documents, (row) => {
      const siteId = siteTag(row.siteId, sites);
      const title = text(row.title, 300);
      const categoryKey = text(row.categoryKey, 60);
      const documentType = text(row.documentType, 40);
      if (siteId === undefined || !title || !categoryKey || !documentType) return null;
       return {
         id: row.id as string, siteId, categoryKey, title, documentType,
         policyKind: optional(row.policyKind, 30),
        summary: optional(row.summary, 2000), documentCode: optional(row.documentCode, 80), revision: optional(row.revision, 40),
        department: optional(row.department, 120), section: optional(row.section, 120),
        effectiveDate: day(row.effectiveDate), validUpto: day(row.validUpto), publishedAt: instant(row.publishedAt),
        externalUrl: httpsUrl(row.externalUrl)
      };
    }),
    rewards: rows<PublicReward>(payload.rewards, (row) => {
      const siteId = siteTag(row.siteId, sites);
      const title = text(row.title, 300);
      const createdAt = instant(row.createdAt);
      if (siteId === undefined || !title || !createdAt) return null;
       return {
         id: row.id as string, siteId, title, description: optional(row.description, 2000),
         recipientName: optional(row.recipientName, 200),
         ...(row.designation !== undefined ? { designation: optional(row.designation, 120) } : {}),
         ...(row.imageUrl !== undefined ? { imageUrl: httpsUrl(row.imageUrl) } : {}),
         createdAt
       };
    }),
    training: rows<PublicTraining>(payload.training, (row) => {
      const title = text(row.title, 300);
      if (!title) return null;
      const contentType = optional(row.contentType, 60);
      // Older payloads have no `kind`; a 'Video' content type still lands in the videos section.
      const kind = row.kind === 'video' || row.kind === 'module'
        ? row.kind
        : (contentType ?? '').toLowerCase() === 'video' ? 'video' : 'module';
      const format = typeof row.format === 'string' && (TRAINING_FORMATS as readonly string[]).includes(row.format)
        ? row.format as PublicTraining['format']
        : null;
      return {
        id: row.id as string, siteId: null, title, contentType, kind, format,
        resourceUrl: httpsUrl(row.resourceUrl), description: optional(row.description, 1000)
      };
    }),
    // Safety Alerts shows every published alert of the company, across all sites.
    alerts: rows<PublicAlert>(payload.alerts, (row) => {
      const siteId = siteTag(row.siteId, sites);
      const title = text(row.title, 300);
      const occurredAt = instant(row.occurredAt);
      const categoryKey = text(row.categoryKey, 40);
      if (siteId === undefined || !title || !occurredAt || !categoryKey) return null;
      return {
        id: row.id as string, siteId, siteName: optional(row.siteName, 200), categoryKey, title, occurredAt,
        area: optional(row.area, 240), description: optional(row.description, 8000) ?? '', rootCause: optional(row.rootCause, 4000),
        immediateActions: lines(row.immediateActions), correctiveActions: lines(row.correctiveActions), lessonsLearned: lines(row.lessonsLearned)
      };
    }, 5000),
    lifeSavingRules: rows<PublicLifeSavingRule>(payload.lifeSavingRules, (row) => {
      const siteId = siteTag(row.siteId, sites);
      const title = text(row.title, 300);
      if (siteId === undefined || !title) return null;
      return { siteId, title, text: optional(row.text, 4000) ?? '' };
    })
  };
}

/** Company-wide rows (no site tag) appear at every site; tagged rows only at their own. */
export function forSite<T extends { siteId: string | null }>(items: readonly T[], siteId: string | null | undefined): T[] {
  return items.filter((item) => item.siteId === null || item.siteId === siteId);
}
