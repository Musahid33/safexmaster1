import 'server-only';
import { createHmac } from 'node:crypto';
import { privilegedClient } from './supabase-auth';
import { MAX_PHOTO_BYTES, REPORT_PHOTO_BUCKET, reportPhotoPath, sniffPhotoType } from '@/lib/reporting/photo';
import type { AcceptedReport, ReportAuthority, ReportRepository } from '@/lib/reporting/receive';
import { FEED_PAGE_SIZE, parseStoredFeed, type ReportFeed } from '@/lib/report-feed';
import type { PublicPortal } from '@/lib/public-portal';
import type { Employee } from '@/lib/types';

/**
 * Server side of the worker portal's write paths: the employee lookup on the report form and
 * report intake. Everything here runs with the service role, so each function takes the
 * company the route already resolved from the URL and scopes every query to it.
 */

type Db = ReturnType<typeof privilegedClient>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MATCHES = 8;

/** Null when the service key is not configured; callers answer 503. */
export function intakeClient(): Db | null {
  try { return privilegedClient(); } catch { return null; }
}

/** The caller's address as the hosting proxy reports it; one shared bucket when it is absent. */
export function clientAddress(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return (forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown').slice(0, 64);
}

/**
 * Fixed-window limits on the public endpoints. Fails closed: an unconfigured or unreachable
 * limiter throws, and the route answers 503 rather than running unlimited.
 */
export async function withinLimits(db: Db, limits: readonly (readonly [key: string, max: number, seconds: number])[]): Promise<boolean> {
  const secret = process.env.AUTH_RATE_LIMIT_SECRET;
  if (!secret || secret.length < 32) throw new Error('Rate limiter not configured');
  for (const [key, max, seconds] of limits) {
    const bucket = createHmac('sha256', secret).update(key).digest('hex');
    const { data, error } = await db.rpc('check_admin_login_limit', { p_bucket: bucket, p_limit: max, p_window_seconds: seconds });
    if (error) throw new Error('Rate limiter unavailable');
    if (data !== true) return false;
  }
  return true;
}

type UserRow = { id: string; display_name: string | null; employee_code: string | null; location_id: string | null; passport_designation: string | null };
const EMPLOYEE_COLUMNS = 'id, display_name, employee_code, location_id, passport_designation';

/** Only what a colleague would see on an ID badge: name, Employee ID, designation, site. */
function toEmployee(row: UserRow): Employee | null {
  const name = (row.display_name ?? '').trim();
  const empNo = (row.employee_code ?? '').trim();
  if (!name || !empNo || !row.location_id) return null;
  return { id: row.id, empNo, name, designation: (row.passport_designation ?? '').trim(), siteId: row.location_id, active: true };
}

/** Current employees of one company, optionally at one of its sites. */
function roster(db: Db, companyId: string, siteId: string | null) {
  let query = db.from('users').select(EMPLOYEE_COLUMNS)
    .eq('company_id', companyId).eq('active', true).is('archived_at', null)
    .not('employee_code', 'is', null).not('location_id', 'is', null);
  if (siteId) query = query.eq('location_id', siteId);
  return query;
}

/** Letters, digits and the punctuation found in names and Employee IDs; nothing a filter could read as syntax. */
export function cleanLookupText(value: string, max: number): string {
  return value.normalize('NFKC').replace(/[^\p{L}\p{M}\p{N} ._'/-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Name or Employee ID search for the report form. Returns at most a handful of matches. */
export async function searchEmployees(db: Db, companyId: string, siteId: string | null, rawQuery: string): Promise<Employee[]> {
  const query = cleanLookupText(rawQuery, 60);
  if (query.length < 2) return [];
  const [byName, byCode] = await Promise.all([
    roster(db, companyId, siteId).ilike('display_name', `%${query}%`).order('display_name').limit(MAX_MATCHES),
    roster(db, companyId, siteId).ilike('employee_code', `${query}%`).order('employee_code').limit(MAX_MATCHES)
  ]);
  if (byName.error || byCode.error) throw new Error('Employee lookup failed');
  const seen = new Set<string>();
  const matches: Employee[] = [];
  // Employee ID matches first: a worker who types their number expects themselves on top.
  for (const row of [...(byCode.data ?? []), ...(byName.data ?? [])] as UserRow[]) {
    const employee = toEmployee(row);
    if (!employee || seen.has(employee.id)) continue;
    seen.add(employee.id);
    matches.push(employee);
  }
  return matches.slice(0, MAX_MATCHES);
}

/** Exact Employee ID match; `siteId` null searches every site of the company. */
export async function findEmployeeByNo(db: Db, companyId: string, siteId: string | null, rawEmployeeNo: string): Promise<Employee | null> {
  const employeeNo = cleanLookupText(rawEmployeeNo, 60);
  if (!employeeNo) return null;
  const { data, error } = await roster(db, companyId, siteId).ilike('employee_code', employeeNo).limit(2);
  if (error) throw new Error('Employee lookup failed');
  // Two employees whose IDs differ only by letter case are ambiguous; do not guess.
  return data?.length === 1 ? toEmployee(data[0] as UserRow) : null;
}

type TrainingUserRow = UserRow;

/**
 * "My Training" lookup: one employee of this company, at any location, by exact Employee Code
 * (case-insensitive, never a roster list), plus every training record saved for them. Former
 * employees are included so their records stay checkable. The caller re-checks the payload
 * with `parseTrainingLookup`; this returns only the badge details and training fields.
 */
export async function lookupTrainingByEmployeeNo(db: Db, portal: PublicPortal, rawEmployeeNo: string) {
  const employeeNo = cleanLookupText(rawEmployeeNo, 60);
  if (!employeeNo) return { employee: null };
  // Escape LIKE wildcards so '_' and '%' in an Employee Code match literally.
  const pattern = employeeNo.replace(/[\\%_]/g, '\\$&');
  const { data, error } = await db.from('users')
    .select('id, display_name, employee_code, location_id, passport_designation')
    .eq('company_id', portal.companyId).not('employee_code', 'is', null)
    .ilike('employee_code', pattern).limit(2);
  if (error) throw new Error('Training lookup failed');
  const rows = (data ?? []) as TrainingUserRow[];
  // Two employees whose IDs differ only by letter case are ambiguous; do not guess.
  if (rows.length !== 1) return { employee: null };
  const user = rows[0];
  const name = (user.display_name ?? '').trim();
  const empCode = (user.employee_code ?? '').trim();
  if (!name || !empCode) return { employee: null };

  let siteName = '';
  if (user.location_id) {
    const { data: site } = await db.from('locations').select('name')
      .eq('company_id', portal.companyId).eq('id', user.location_id).limit(1);
    siteName = ((site ?? [])[0]?.name as string | undefined)?.trim() ?? '';
  }

  const { data: recordRows, error: recordError } = await db.from('training_records')
    .select('id, title, hours, venue, trainer, held_on, status')
    .eq('company_id', portal.companyId).eq('user_id', user.id)
    .order('held_on', { ascending: false }).order('created_at', { ascending: false }).limit(500);
  if (recordError) throw new Error('Training lookup failed');

  const records = (recordRows ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    title: String(row.title ?? ''),
    hours: Number(row.hours ?? 0),
    venue: (row.venue as string | null) ?? null,
    trainer: (row.trainer as string | null) ?? null,
    heldOn: String(row.held_on ?? '').slice(0, 10),
    status: row.status === 'pending' ? 'pending' : 'completed'
  }));

  return {
    employee: { name, empCode, designation: (user.passport_designation ?? '').trim(), siteName },
    records
  };
}

/** Who may file a report on this portal, decided from the server's own records. */
export function reportAuthority(db: Db, portal: PublicPortal): ReportAuthority {
  return {
    companyId: portal.companyId,
    // The portal lists only this company's active sites.
    maySubmitToSite: async (siteId) => portal.sites.some((site) => site.id === siteId),
    // The portal has no worker login: selecting yourself from your own site's roster is the
    // identification. The id must be a current employee of this company at this site.
    mayReportAsEmployee: async (employeeId, siteId) => {
      if (!UUID.test(employeeId) || !UUID.test(siteId)) return false;
      const { data, error } = await roster(db, portal.companyId, siteId).eq('id', employeeId).limit(1);
      if (error) throw new Error('Reporter check failed');
      return (data ?? []).length === 1;
    }
  };
}

/** How long a photo link in the feed works. The screen offers Refresh once it has expired. */
const PHOTO_LINK_SECONDS = 600;

/**
 * One page of the company's shared safety feed for View Reports: every active site, or one.
 * The database function decides what is shared (safety types only, this company only); the
 * result is checked again here, and each photo path is exchanged for a short-lived link.
 */
export async function loadReportFeed(db: Db, portal: PublicPortal, siteId: string | null, offset: number): Promise<ReportFeed> {
  const { data, error } = await db.rpc('get_public_report_feed', {
    p_slug: portal.companySlug, p_location: siteId, p_offset: offset, p_limit: FEED_PAGE_SIZE
  });
  if (error) throw new Error('Report feed failed');
  const stored = parseStoredFeed(data, portal.companyId, portal.sites.map((site) => site.id));
  if (!stored) throw new Error('Report feed failed');

  const paths = stored.reports.flatMap((entry) => (entry.photoPath ? [entry.photoPath] : []));
  const links = new Map<string, string>();
  if (paths.length > 0) {
    // A photo that cannot be signed just shows as expired; the report itself still lists.
    const signed = await db.storage.from(REPORT_PHOTO_BUCKET).createSignedUrls(paths, PHOTO_LINK_SECONDS);
    for (const item of signed.data ?? []) if (item.path && item.signedUrl && !item.error) links.set(item.path, item.signedUrl);
  }
  return {
    total: stored.total,
    reports: stored.reports.map(({ report, photoPath }) => ({ ...report, photoUrl: (photoPath && links.get(photoPath)) || null }))
  };
}

type StoredReport = { type: string; description: string; location_id: string; anonymous: boolean; reporter_user_id: string | null };

/**
 * Saves a report that `receiveReport` has already validated and authorised.
 *
 * The device's request id is the idempotency key: resending the same report answers
 * `duplicate`, and a different report under a used id answers `conflict`. The photo is stored
 * before the row and removed again if the row cannot be written, so a failed save leaves
 * neither half behind.
 */
export function reportRepository(db: Db): ReportRepository {
  async function existing(report: AcceptedReport): Promise<'duplicate' | 'conflict' | null> {
    const { data, error } = await db.from('reports').select('type, description, location_id, anonymous, reporter_user_id')
      .eq('company_id', report.companyId).eq('request_id', report.requestId).limit(1);
    if (error) throw new Error('Report lookup failed');
    const row = (data ?? [])[0] as StoredReport | undefined;
    if (!row) return null;
    const same = row.type === report.report.type && row.description === report.report.description
      && row.location_id === report.siteId && row.anonymous === report.report.anonymous
      && (row.reporter_user_id ?? null) === (report.report.employeeId ?? null);
    return same ? 'duplicate' : 'conflict';
  }

  return {
    async save(report) {
      const earlier = await existing(report);
      if (earlier) return earlier;

      const r = report.report;
      let reporterName: string | null = null;
      if (!r.anonymous && r.employeeId) {
        const { data, error } = await db.from('users').select('display_name')
          .eq('company_id', report.companyId).eq('id', r.employeeId).limit(1);
        if (error) throw new Error('Reporter lookup failed');
        reporterName = ((data ?? [])[0]?.display_name as string | null | undefined)?.trim() || null;
      }

      let photoPath: string | null = null;
      if (report.attachment) {
        if (report.attachment.size > MAX_PHOTO_BYTES) throw new Error('Photo too large');
        const bytes = new Uint8Array(await report.attachment.arrayBuffer());
        const type = sniffPhotoType(bytes);
        const path = type && reportPhotoPath(report.companyId, report.requestId, type);
        if (!type || !path) throw new Error('Unsupported photo');
        const upload = await db.storage.from(REPORT_PHOTO_BUCKET).upload(path, bytes, { contentType: type.mime, upsert: true });
        if (upload.error) throw new Error('Photo could not be stored');
        photoPath = path;
      }

      const { error } = await db.from('reports').insert({
        company_id: report.companyId, location_id: report.siteId, request_id: report.requestId,
        type: r.type, category: r.category, description: r.description,
        area: r.area || null, department: r.department, incident_at: r.incidentAt,
        immediate_action: r.immediateAction || null, severity: r.severity === null ? null : String(r.severity),
        anonymous: r.anonymous, reporter_name: r.anonymous ? null : reporterName,
        reporter_user_id: r.anonymous ? null : r.employeeId, visibility: report.visibility,
        photo_path: photoPath, status: 'open'
      });
      if (!error) return 'created';

      // Lost a race with a retry of the same request: the other attempt owns the row and photo.
      if (error.code === '23505') {
        const winner = await existing(report);
        if (winner) return winner;
      }
      if (photoPath) await db.storage.from(REPORT_PHOTO_BUCKET).remove([photoPath]).catch(() => undefined);
      throw new Error('Report could not be saved');
    }
  };
}
