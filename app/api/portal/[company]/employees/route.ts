import { loadPublicPortal } from '@/lib/server/public-portal';
import { clientAddress, findEmployeeByNo, intakeClient, searchEmployees, withinLimits } from '@/lib/server/portal-intake';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/**
 * Employee lookup for the report form and the profile search.
 *
 *   ?site=<site id>&q=<name or Employee ID>   up to 8 matches at that site
 *   ?no=<Employee ID>[&site=<site id>]        one exact match (company-wide without a site)
 *
 * There is no worker login, so this is a public endpoint for a published portal. It is
 * limited per caller and per company, needs at least two characters, never lists the roster,
 * and returns only name, Employee ID, designation and site.
 */
export async function GET(request: Request, { params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const portal = await loadPublicPortal(company);
  if (!portal) return json({ error: 'not_found' }, 404);

  const url = new URL(request.url);
  const site = url.searchParams.get('site') ?? '';
  const query = url.searchParams.get('q') ?? '';
  const employeeNo = url.searchParams.get('no') ?? '';
  if (query.length > 80 || employeeNo.length > 80) return json({ error: 'invalid' }, 400);
  // A site that is not one of this company's published sites is a bad request, not a search.
  if (site && (!UUID.test(site) || !portal.sites.some((item) => item.id === site))) return json({ error: 'invalid' }, 400);
  // Name search always needs a site: it is never a company-wide roster browse.
  if (!employeeNo && (!site || query.trim().length < 2)) return json({ employees: [] });

  const db = intakeClient();
  if (!db) return json({ error: 'unavailable' }, 503);
  try {
    const allowed = await withinLimits(db, [
      [`portal-lookup:${portal.companyId}`, 600, 60],
      [`portal-lookup:${portal.companyId}:${clientAddress(request)}`, 40, 60]
    ]);
    if (!allowed) return json({ error: 'rate_limited' }, 429);
    if (employeeNo) {
      const employee = await findEmployeeByNo(db, portal.companyId, site || null, employeeNo);
      return json({ employees: employee ? [employee] : [] });
    }
    return json({ employees: await searchEmployees(db, portal.companyId, site, query) });
  } catch { return json({ error: 'unavailable' }, 503); }
}
