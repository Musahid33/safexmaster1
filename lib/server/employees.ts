import 'server-only';
import { privilegedClient } from './supabase-auth';

export type EmployeeRow = {
  id: string;
  name: string;
  code: string;
  department: string | null;
  departmentId: string | null;
  location: string | null;
  locationId: string | null;
  active: boolean;
  archived: boolean;
  createdAt: string;
  photoUrl: string | null;
};
export type EmployeeDirectory = {
  employees: EmployeeRow[];
  locations: { id: string; name: string }[];
  departments: { id: string; name: string }[];
  /** False when the archival migration has not been applied yet. */
  archivalReady: boolean;
};
export type EmployeePassport = {
  employee: EmployeeRow;
  details: { designation: string | null; skillGrade: string | null; validUntil: string | null; photoUrl: string | null };
  rewards: { id: string; title: string; description: string | null; locationName: string | null; createdAt: string }[];
};

type UserRow = {
  id: string; display_name: string | null; employee_code: string | null;
  location_id: string | null; department_id: string | null; active: boolean;
  created_at: string; archived_at?: string | null; passport_designation?: string | null; passport_skill_grade?: string | null; passport_valid_until?: string | null; passport_photo_url?: string | null;
};

function mapEmployee(row: UserRow, locationName: Map<string, string>, departmentName: Map<string, string>): EmployeeRow {
  return {
    id: row.id,
    name: (row.display_name ?? '').trim() || '—',
    code: (row.employee_code ?? '').trim() || '—',
    department: row.department_id ? departmentName.get(row.department_id) ?? null : null,
    departmentId: row.department_id,
    location: row.location_id ? locationName.get(row.location_id) ?? null : null,
    locationId: row.location_id,
    active: row.active,
    archived: Boolean(row.archived_at),
    createdAt: row.created_at
    ,photoUrl: row.passport_photo_url ?? null
  };
}

async function loadLookups(db: ReturnType<typeof privilegedClient>, companyId: string) {
  const [locationsResult, departmentsResult] = await Promise.all([
    db.from('locations').select('id, name').eq('company_id', companyId).eq('active', true).order('name'),
    db.from('departments').select('id, name').eq('company_id', companyId).order('name')
  ]);
  if (locationsResult.error || departmentsResult.error) return null;
  return {
    locations: (locationsResult.data ?? []).map((l: { id: string; name: string }) => ({ id: l.id, name: l.name })),
    departments: (departmentsResult.data ?? []).map((d: { id: string; name: string }) => ({ id: d.id, name: d.name }))
  };
}

/** Loads the company's employees plus the location/department lists for the management forms. */
export async function loadEmployees(companyId: string | null, locationId: string | null = null): Promise<EmployeeDirectory | null> {
  if (!companyId) return null;
  let db: ReturnType<typeof privilegedClient>;
  try { db = privilegedClient(); } catch { return null; }
  try {
    const lookups = await loadLookups(db, companyId);
    if (!lookups) return null;
    const locationName = new Map(lookups.locations.map((l) => [l.id, l.name]));
    const departmentName = new Map(lookups.departments.map((d) => [d.id, d.name]));

    let archivalQuery = db.from('users')
       .select('id, display_name, employee_code, location_id, department_id, active, archived_at, created_at, passport_photo_url')
      .eq('company_id', companyId).order('created_at', { ascending: false }).limit(500);
    if (locationId) archivalQuery = archivalQuery.eq('location_id', locationId);
    const withArchival = await archivalQuery;
    let rows: UserRow[] | null = (withArchival.data ?? null) as UserRow[] | null;
    let archivalReady = true;
    if (withArchival.error) {
      // Archival migration not applied yet — fall back gracefully.
      let fallbackQuery = db.from('users')
         .select('id, display_name, employee_code, location_id, department_id, active, created_at, passport_photo_url')
        .eq('company_id', companyId).order('created_at', { ascending: false }).limit(500);
      if (locationId) fallbackQuery = fallbackQuery.eq('location_id', locationId);
      const fallback = await fallbackQuery;
      archivalReady = false;
      if (fallback.error) return null;
      rows = (fallback.data ?? []) as UserRow[];
    }
    if (!rows) return null;

    const employees = rows.map((row) => mapEmployee(row, locationName, departmentName));
    return { employees, locations: lookups.locations, departments: lookups.departments, archivalReady };
  } catch { return null; }
}

/** Read-only safety passport for one employee: profile + recognition received. */
export async function loadEmployeePassport(companyId: string | null, employeeId: string): Promise<EmployeePassport | null> {
  if (!companyId || !employeeId) return null;
  let db: ReturnType<typeof privilegedClient>;
  try { db = privilegedClient(); } catch { return null; }
  try {
    const lookups = await loadLookups(db, companyId);
    if (!lookups) return null;
    const { data: rows, error } = await db.from('users')
       .select('id, display_name, employee_code, location_id, department_id, active, archived_at, created_at, passport_designation, passport_skill_grade, passport_valid_until, passport_photo_url')
      .eq('company_id', companyId).eq('id', employeeId).limit(1);
    const row = (rows ?? [])[0] as UserRow | undefined;
    if (error || !row) return null;
    const locationName = new Map(lookups.locations.map((l) => [l.id, l.name]));
    const departmentName = new Map(lookups.departments.map((d) => [d.id, d.name]));

    const { data: rewardRows } = await db.from('rewards')
      .select('id, title, description, location_id, created_at')
      .eq('company_id', companyId).eq('recipient_user_id', employeeId).order('created_at', { ascending: false }).limit(20);

    return {
      employee: mapEmployee(row, locationName, departmentName),
       details: { designation: row.passport_designation ?? null, skillGrade: row.passport_skill_grade ?? null, validUntil: row.passport_valid_until ?? null, photoUrl: row.passport_photo_url ?? null },
      rewards: (rewardRows ?? []).map((reward: { id: string; title: string; description: string | null; location_id: string | null; created_at: string }) => ({
        id: reward.id,
        title: reward.title,
        description: reward.description,
        locationName: reward.location_id ? locationName.get(reward.location_id) ?? null : null,
        createdAt: reward.created_at
      }))
    };
  } catch { return null; }
}
