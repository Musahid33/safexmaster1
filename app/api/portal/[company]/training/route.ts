import { loadPublicPortal } from '@/lib/server/public-portal';
import { clientAddress, intakeClient, lookupTrainingByEmployeeNo, withinLimits } from '@/lib/server/portal-intake';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/**
 * "My Training" on the worker portal: one employee's training records by exact Employee Code.
 *
 * There is no worker login, so this is a public endpoint for a published portal, limited per
 * caller and per company. It searches every location of the company the URL points to, never
 * lists employees, and returns only name, Employee Code, designation, site and training
 * details (training name, hours, venue, date, trainer, status).
 */
export async function GET(request: Request, { params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const portal = await loadPublicPortal(company);
  if (!portal) return json({ error: 'not_found' }, 404);

  const url = new URL(request.url);
  const employeeNo = url.searchParams.get('no') ?? '';
  if (employeeNo.length > 80) return json({ error: 'invalid' }, 400);
  if (!employeeNo.trim()) return json({ employee: null });

  const db = intakeClient();
  if (!db) return json({ error: 'unavailable' }, 503);
  try {
    const allowed = await withinLimits(db, [
      [`portal-training:${portal.companyId}`, 600, 60],
      [`portal-training:${portal.companyId}:${clientAddress(request)}`, 40, 60]
    ]);
    if (!allowed) return json({ error: 'rate_limited' }, 429);
    return json(await lookupTrainingByEmployeeNo(db, portal, employeeNo));
  } catch { return json({ error: 'unavailable' }, 503); }
}
