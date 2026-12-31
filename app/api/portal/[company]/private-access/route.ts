import { createHmac, timingSafeEqual } from 'node:crypto';
import { loadPublicPortal } from '@/lib/server/public-portal';
import { clientAddress, intakeClient, withinLimits } from '@/lib/server/portal-intake';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(request: Request, { params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const portal = await loadPublicPortal(company);
  if (!portal) return json({ error: 'not_found' }, 404);
  const body = await request.json().catch(() => null) as { employeeId?: string; pin?: string } | null;
  const employeeId = String(body?.employeeId ?? '').trim().toUpperCase();
  const pin = String(body?.pin ?? '').trim();
  if (!employeeId || !/^\d{4}$/.test(pin)) return json({ error: 'invalid' }, 400);
  const db = intakeClient();
  if (!db) return json({ error: 'unavailable' }, 503);
  if (!await withinLimits(db, [[`passport-pin:${portal.companyId}:${clientAddress(request)}`, 10, 900]])) return json({ error: 'rate_limited' }, 429);
  const { data: employee, error } = await db.from('users').select('passport_pin_hash').eq('company_id', portal.companyId).eq('employee_code', employeeId).eq('active', true).maybeSingle();
  const secret = process.env.AUTH_RATE_LIMIT_SECRET;
  if (error || !employee?.passport_pin_hash || !secret || secret.length < 32) return json({ ok: false }, 200);
  const expected = Buffer.from(employee.passport_pin_hash, 'hex');
  const actual = Buffer.from(createHmac('sha256', secret).update(`passport-pin:${pin}`).digest('hex'), 'hex');
  return json({ ok: expected.length === actual.length && timingSafeEqual(expected, actual) });
}
