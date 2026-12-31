import 'server-only';
import { privilegedClient } from './supabase-auth';

export type Named = { id: string; name: string };

export type ReportRow = {
  id: string; reference: string; type: string; category: string | null; title: string | null;
  description: string; severity: string | null; locationName: string; status: string;
  reporter: string | null; anonymous: boolean; createdAt: string;
};
export type ReportFamily = 'all' | 'near-miss' | 'hazard' | 'observation' | 'incident' | 'feedback-suggestions' | 'grievances-speak-up';
const FAMILY_TYPES: Record<Exclude<ReportFamily, 'all'>, string[]> = {
  'near-miss': ['Near Miss'],
  hazard: ['Hazard'],
  observation: ['Safety Observation', 'Unsafe Condition', 'Unsafe Act'],
  incident: ['Incident'],
  'feedback-suggestions': ['Feedback', 'Suggestion'],
  'grievances-speak-up': ['Grievance', 'Speak Up']
};

export type TrainingRow = {
  id: string; title: string; kind: 'video' | 'module'; format: string | null;
  resourceUrl: string | null; description: string | null; contentType: string | null;
  status: string; createdAt: string;
};
export type TrainingRecordRow = {
  id: string; employeeName: string; employeeCode: string; title: string; hours: number;
  venue: string | null; trainer: string | null; heldOn: string; status: string; createdAt: string;
};
export type RewardRow = { id: string; title: string; description: string | null; recipientName: string | null; locationName: string | null; status: string; createdAt: string };
export type EventRow = { id: string; title: string; description: string | null; locationName: string | null; startsAt: string | null; status: string; createdAt: string };
export type CircularRow = { id: string; title: string; body: string | null; kind: string; published: boolean; createdAt: string };
export type LocationRow = { id: string; name: string; code: string | null; region: string | null; emergencyNumber: string | null; active: boolean; createdAt: string };
export type DepartmentRow = { id: string; name: string; locationName: string | null; employees: number; createdAt: string };
export type RoleRow = { id: string; name: string; description: string | null; createdAt: string };
export type NotificationRow = { id: string; title: string; body: string | null; read: boolean; createdAt: string };
export type CompanySettings = { name: string; code: string | null; logoUrl: string | null; about: string | null; services: string | null; address: string | null; email: string | null; mobile: string | null };
export type AnalyticsData = { byType: { label: string; count: number }[]; byStatus: { label: string; count: number }[]; byLocation: { label: string; count: number }[]; totalReports: number; publishedTraining: number; totalRewards: number };
export type AdminProfile = { name: string; username: string | null; locationName: string | null; joinedAt: string; mobile: string | null; photoUrl: string | null };

function client(): ReturnType<typeof privilegedClient> | null {
  try { return privilegedClient(); } catch { return null; }
}

async function locationNames(db: ReturnType<typeof privilegedClient>, companyId: string): Promise<Map<string, string>> {
  const { data } = await db.from('locations').select('id, name').eq('company_id', companyId);
  return new Map((data ?? []).map((l: { id: string; name: string }) => [l.id, l.name]));
}

export async function loadReports(companyId: string | null, family: ReportFamily, locationId: string | null = null): Promise<ReportRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const names = await locationNames(db, companyId);
    let query = db.from('reports')
      .select('id, type, category, title, description, severity, location_id, status, anonymous, reporter_name, created_at')
      .eq('company_id', companyId).order('created_at', { ascending: false }).limit(300);
    if (family !== 'all') query = query.in('type', FAMILY_TYPES[family]);
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    if (error) return null;
    return (data ?? []).map((row: Record<string, unknown>, index: number) => ({
      id: String(row.id),
      reference: `R-${String((data!.length - index)).padStart(3, '0')}`,
      type: String(row.type),
      category: (row.category as string | null) ?? null,
      title: (row.title as string | null) ?? null,
      description: String(row.description ?? ''),
      severity: (row.severity as string | null) ?? null,
      locationName: names.get(String(row.location_id)) ?? '—',
      status: String(row.status),
      reporter: row.anonymous ? null : ((row.reporter_name as string | null) ?? null),
      anonymous: Boolean(row.anonymous),
      createdAt: String(row.created_at)
    }));
  } catch { return null; }
}

/** Training material is company-wide: it is never filtered by the console's selected location. */
export async function loadTraining(companyId: string | null): Promise<TrainingRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const { data, error } = await db.from('training')
      .select('id, title, kind, format, resource_url, description, content_type, status, created_at')
      .eq('company_id', companyId).order('sort_order').order('created_at', { ascending: false }).limit(200);
    if (error) return null;
    return (data ?? []).map((row: Record<string, unknown>) => {
      const contentType = (row.content_type as string | null) ?? null;
      // Older rows have no kind; a 'Video' content type still lists as a video.
      const kind: 'video' | 'module' = row.kind === 'video' || row.kind === 'module'
        ? row.kind
        : (contentType ?? '').toLowerCase() === 'video' ? 'video' : 'module';
      return {
        id: String(row.id), title: String(row.title), kind,
        format: (row.format as string | null) ?? null,
        resourceUrl: (row.resource_url as string | null) ?? null,
        description: (row.description as string | null) ?? null,
        contentType, status: String(row.status), createdAt: String(row.created_at)
      };
    });
  } catch { return null; }
}

/** Every employee training record of the company, newest first, with the employee's badge details. */
export async function loadTrainingRecords(companyId: string | null): Promise<TrainingRecordRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const { data, error } = await db.from('training_records')
      .select('id, user_id, title, hours, venue, trainer, held_on, status, created_at')
      .eq('company_id', companyId).order('held_on', { ascending: false }).order('created_at', { ascending: false }).limit(500);
    if (error) return null;
    const { data: userRows } = await db.from('users').select('id, display_name, employee_code').eq('company_id', companyId);
    const people = new Map((userRows ?? []).map((u: Record<string, unknown>) => [String(u.id), {
      name: ((u.display_name as string | null) ?? '').trim(), code: ((u.employee_code as string | null) ?? '').trim()
    }]));
    return (data ?? []).map((row: Record<string, unknown>) => {
      const person = people.get(String(row.user_id));
      return {
        id: String(row.id),
        employeeName: person?.name || '—',
        employeeCode: person?.code || '—',
        title: String(row.title),
        hours: Number(row.hours ?? 0),
        venue: (row.venue as string | null) ?? null,
        trainer: (row.trainer as string | null) ?? null,
        heldOn: String(row.held_on ?? '').slice(0, 10),
        status: String(row.status),
        createdAt: String(row.created_at)
      };
    });
  } catch { return null; }
}

export async function loadRewards(companyId: string | null, locationId: string | null = null): Promise<RewardRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const names = await locationNames(db, companyId);
    let query = db.from('rewards').select('id, title, description, recipient_user_id, location_id, status, created_at')
      .eq('company_id', companyId).order('created_at', { ascending: false }).limit(200);
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    if (error) return null;
    const { data: userRows } = await db.from('users').select('id, display_name').eq('company_id', companyId);
    const userName = new Map((userRows ?? []).map((u: { id: string; display_name: string | null }) => [u.id, u.display_name]));
    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id), title: String(row.title), description: (row.description as string | null) ?? null,
      recipientName: row.recipient_user_id ? userName.get(String(row.recipient_user_id)) ?? null : null,
      locationName: row.location_id ? names.get(String(row.location_id)) ?? null : null,
      status: String(row.status), createdAt: String(row.created_at)
    }));
  } catch { return null; }
}

export async function loadEvents(companyId: string | null, locationId: string | null = null): Promise<EventRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const names = await locationNames(db, companyId);
    let query = db.from('events').select('id, title, description, location_id, starts_at, status, created_at')
      .eq('company_id', companyId).order('created_at', { ascending: false }).limit(200);
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    if (error) return null;
    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id), title: String(row.title), description: (row.description as string | null) ?? null,
      locationName: row.location_id ? names.get(String(row.location_id)) ?? null : null,
      startsAt: (row.starts_at as string | null) ?? null, status: String(row.status), createdAt: String(row.created_at)
    }));
  } catch { return null; }
}

export async function loadCirculars(companyId: string | null): Promise<CircularRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const { data, error } = await db.from('circulars').select('id, title, body, kind, is_published, created_at')
      .eq('company_id', companyId).order('created_at', { ascending: false }).limit(200);
    if (error) return null;
    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id), title: String(row.title), body: (row.body as string | null) ?? null,
      kind: String(row.kind ?? 'circular'), published: Boolean(row.is_published), createdAt: String(row.created_at)
    }));
  } catch { return null; }
}

export async function loadLocations(companyId: string | null): Promise<LocationRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const { data, error } = await db.from('locations').select('id, name, code, region, emergency_number, active, created_at')
      .eq('company_id', companyId).order('name');
    if (error) return null;
    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id), name: String(row.name), code: (row.code as string | null) ?? null,
      region: (row.region as string | null) ?? null, emergencyNumber: (row.emergency_number as string | null) ?? null,
      active: Boolean(row.active), createdAt: String(row.created_at)
    }));
  } catch { return null; }
}

export async function loadDepartments(companyId: string | null): Promise<DepartmentRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const names = await locationNames(db, companyId);
    const { data, error } = await db.from('departments').select('id, name, location_id, created_at')
      .eq('company_id', companyId).order('name');
    if (error) return null;
    const { data: userRows } = await db.from('users').select('department_id').eq('company_id', companyId).eq('active', true);
    const counts = new Map<string, number>();
    for (const row of userRows ?? []) {
      const key = String((row as { department_id: string | null }).department_id ?? '');
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id), name: String(row.name),
      locationName: row.location_id ? names.get(String(row.location_id)) ?? null : null,
      employees: counts.get(String(row.id)) ?? 0, createdAt: String(row.created_at)
    }));
  } catch { return null; }
}

export async function loadRoles(companyId: string | null): Promise<RoleRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const { data, error } = await db.from('roles').select('id, name, description, created_at')
      .eq('company_id', companyId).order('name');
    if (error) return null;
    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id), name: String(row.name), description: (row.description as string | null) ?? null, createdAt: String(row.created_at)
    }));
  } catch { return null; }
}

export async function loadNotifications(companyId: string | null): Promise<NotificationRow[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const { data, error } = await db.from('notifications').select('id, title, body, read_at, created_at')
      .eq('company_id', companyId).order('created_at', { ascending: false }).limit(100);
    if (error) return null;
    return (data ?? []).map((row: Record<string, unknown>) => ({
      id: String(row.id), title: String(row.title), body: (row.body as string | null) ?? null,
      read: Boolean(row.read_at), createdAt: String(row.created_at)
    }));
  } catch { return null; }
}

export async function loadCompanySettings(companyId: string | null): Promise<CompanySettings | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const { data: company, error } = await db.from('companies').select('name, code').eq('id', companyId).single();
    if (error || !company) return null;
    const { data: settings, error: settingsError } = await db.from('company_settings').select('logo_url, about, services, address, email, mobile').eq('company_id', companyId).maybeSingle();
    if (settingsError) return null;
    return {
      logoUrl: (settings?.logo_url as string | null) ?? null,
      name: String(company.name), code: (company.code as string | null) ?? null,
      about: (settings?.about as string | null) ?? null, services: (settings?.services as string | null) ?? null,
      address: (settings?.address as string | null) ?? null, email: (settings?.email as string | null) ?? null,
      mobile: (settings?.mobile as string | null) ?? null
    };
  } catch { return null; }
}

export async function loadAdminProfile(companyId: string | null, userId: string | null): Promise<AdminProfile | null> {
  if (!companyId || !userId) return null;
  const db = client();
  if (!db) return null;
  try {
    const { data: rows, error } = await db.from('users').select('id, display_name, location_id, created_at, profile_mobile, profile_photo_url')
      .eq('company_id', companyId).eq('auth_user_id', userId).limit(1);
    if (error || !rows?.[0]) return null;
    const names = await locationNames(db, companyId);
    const { data: adminRows } = await db.from('company_admins').select('username')
      .eq('company_id', companyId).eq('user_id', rows[0].id).limit(1);
    return {
      mobile: (rows[0].profile_mobile as string | null) ?? null,
      photoUrl: (rows[0].profile_photo_url as string | null) ?? null,
      name: (rows[0].display_name as string | null)?.trim() || 'Company Admin',
      username: (adminRows?.[0]?.username as string | null) ?? null,
      locationName: rows[0].location_id ? names.get(String(rows[0].location_id)) ?? null : null,
      joinedAt: String(rows[0].created_at)
    };
  } catch { return null; }
}

export async function loadAnalytics(companyId: string | null): Promise<AnalyticsData | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const names = await locationNames(db, companyId);
    const [reports, training, rewards] = await Promise.all([
      db.from('reports').select('type, status, location_id').eq('company_id', companyId),
      db.from('training').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('status', 'published'),
      db.from('rewards').select('id', { count: 'exact', head: true }).eq('company_id', companyId)
    ]);
    if (reports.error) return null;
    const count = (key: (row: Record<string, unknown>) => string) => {
      const map = new Map<string, number>();
      for (const row of reports.data ?? []) { const k = key(row); map.set(k, (map.get(k) ?? 0) + 1); }
      return [...map.entries()].map(([label, n]) => ({ label, count: n })).sort((a, b) => b.count - a.count);
    };
    return {
      byType: count((r) => String(r.type)),
      byStatus: count((r) => String(r.status)),
      byLocation: count((r) => names.get(String(r.location_id)) ?? '—'),
      totalReports: (reports.data ?? []).length,
      publishedTraining: training.count ?? 0,
      totalRewards: rewards.count ?? 0
    };
  } catch { return null; }
}

export type InjuryFreeSite = { id: string; name: string; startDate: string | null };
export async function loadInjuryFreeSites(companyId: string | null): Promise<InjuryFreeSite[] | null> {
  if (!companyId) return null;
  const db = client();
  if (!db) return null;
  try {
    const { data, error } = await db.from('locations').select('id, name, injury_free_start_date').eq('company_id', companyId).eq('active', true).order('name');
    if (error) return null;
    return (data ?? []).map((row: { id: string; name: string; injury_free_start_date: string | null }) => ({ id: row.id, name: row.name, startDate: row.injury_free_start_date }));
  } catch { return null; }
}
