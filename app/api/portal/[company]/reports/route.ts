import { loadPublicPortal } from '@/lib/server/public-portal';
import { clientAddress, intakeClient, reportAuthority, reportRepository, withinLimits } from '@/lib/server/portal-intake';
import { MAX_PHOTO_BYTES } from '@/lib/reporting/photo';
import { receiveReport } from '@/lib/reporting/receive';

export const dynamic = 'force-dynamic';

const MAX_ENVELOPE_CHARS = 40_000;
/** Photo plus the envelope and multipart framing. */
const MAX_BODY_BYTES = MAX_PHOTO_BYTES + 256 * 1024;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const STATUS = { invalid: 400, unauthorized: 403, conflict: 409, unavailable: 503 } as const;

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
