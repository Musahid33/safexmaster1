import { loadPublicPortal } from '@/lib/server/public-portal';
import { clientAddress, intakeClient, loadReportFeed, reportAuthority, reportRepository, withinLimits } from '@/lib/server/portal-intake';
import { MAX_PHOTO_BYTES } from '@/lib/reporting/photo';
import { receiveReport } from '@/lib/reporting/receive';

export const dynamic = 'force-dynamic';

const MAX_ENVELOPE_CHARS = 40_000;
/** Photo plus the envelope and multipart framing. */
const MAX_BODY_BYTES = MAX_PHOTO_BYTES + 256 * 1024;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const STATUS = { invalid: 400, unauthorized: 403, conflict: 409, unavailable: 503 } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The company's shared safety feed for View Reports.
 *
 *   ?site=<site id>   one site; without it, every active site of the company
 *   ?offset=<n>       how many reports the screen already has (pages of 100, newest first)
 *
 * The company comes from the URL. Only safety reports are returned — Grievance, Speak Up,
 * Suggestion and Feedback are excluded in the database — with the reporter's name but never
 * an Employee ID or contact detail. Public like the portal itself, so it is rate limited.
 */
export async function GET(request: Request, { params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const portal = await loadPublicPortal(company);
  if (!portal) return json({ error: 'not_found' }, 404);

  const url = new URL(request.url);
  const site = url.searchParams.get('site') ?? '';
  const offsetText = url.searchParams.get('offset') ?? '0';
  if (site && (!UUID.test(site) || !portal.sites.some((item) => item.id === site))) return json({ error: 'invalid' }, 400);
  if (!/^\d{1,6}$/.test(offsetText)) return json({ error: 'invalid' }, 400);

  const db = intakeClient();
  if (!db) return json({ error: 'unavailable' }, 503);
  try {
    const allowed = await withinLimits(db, [
      [`portal-feed:${portal.companyId}`, 600, 60],
      [`portal-feed:${portal.companyId}:${clientAddress(request)}`, 40, 60]
    ]);
    if (!allowed) return json({ error: 'rate_limited' }, 429);
    return json(await loadReportFeed(db, portal, site || null, Number(offsetText)));
  } catch { return json({ error: 'unavailable' }, 503); }
}

/**
 * Receives one report from the worker portal.
 *
 * Body: multipart form with `envelope` (the versioned JSON envelope) and an optional `photo`.
 * The company comes from the URL and is resolved on the server; the tenant, site and reporter
 * named inside the envelope are claims that `receiveReport` checks against it. The response
 * acknowledges only after the report is stored, which is what lets the device drop its copy.
 */
export async function POST(request: Request, { params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const portal = await loadPublicPortal(company);
  if (!portal) return json({ accepted: false, reason: 'unauthorized' }, 404);

  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return json({ accepted: false, reason: 'invalid' }, 413);

  const db = intakeClient();
  if (!db) return json({ accepted: false, reason: 'unavailable' }, 503);
  try {
    const allowed = await withinLimits(db, [
      [`portal-report:${portal.companyId}`, 300, 60],
      [`portal-report:${portal.companyId}:${clientAddress(request)}`, 12, 600]
    ]);
    if (!allowed) return json({ accepted: false, reason: 'unavailable' }, 429);
  } catch { return json({ accepted: false, reason: 'unavailable' }, 503); }

  let input: unknown;
  try {
    const form = await request.formData();
    const envelope = form.get('envelope');
    const photo = form.get('photo');
    if (typeof envelope !== 'string' || envelope.length > MAX_ENVELOPE_CHARS) return json({ accepted: false, reason: 'invalid' }, 400);
    if (photo !== null && !(photo instanceof Blob)) return json({ accepted: false, reason: 'invalid' }, 400);
    const parsed: unknown = JSON.parse(envelope);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ accepted: false, reason: 'invalid' }, 400);
    input = { ...parsed, attachment: photo && photo.size > 0 ? photo : null };
  } catch { return json({ accepted: false, reason: 'invalid' }, 400); }

  const result = await receiveReport(input, reportAuthority(db, portal), reportRepository(db));
  return json(result, result.accepted ? 200 : STATUS[result.reason]);
}
