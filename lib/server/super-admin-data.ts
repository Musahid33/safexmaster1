import 'server-only';
import { privilegedClient } from './supabase-auth';

export type CompanyRow = {
  id: string; name: string; slug: string; code: string | null;
  active: boolean; plan: string; trialEndsAt: string | null; subscriptionEndsAt: string | null; createdAt: string;
  employees: number; locations: number; reports: number; admins: number;
};

export type PlatformStats = {
  companies: number; activeCompanies: number; totalEmployees: number; totalReports: number; totalAdmins: number;
};

export type CompanyAdminRow = { id: string; username: string; companyName: string | null; createdAt: string };

async function db() {
  try { return await privilegedClient(); } catch { return null; }
}

export async function loadPlatformStats(): Promise<PlatformStats | null> {
  const supabase = await db();
  if (!supabase) return null;
  try {
    const [companies, active, employees, reports, admins] = await Promise.all([
      supabase.from('companies').select('id', { count: 'exact', head: true }),
      supabase.from('companies').select('id', { count: 'exact', head: true }).eq('active', true),
      supabase.from('users').select('id', { count: 'exact', head: true }).not('company_id', 'is', null),
      supabase.from('reports').select('id', { count: 'exact', head: true }),
      supabase.from('company_admins').select('user_id', { count: 'exact', head: true })
    ]);
    if ([companies, active, employees, reports, admins].some((result) => result.error)) return null;
    return {
      companies: companies.count ?? 0, activeCompanies: active.count ?? 0,
      totalEmployees: employees.count ?? 0, totalReports: reports.count ?? 0, totalAdmins: admins.count ?? 0
    };
  } catch { return null; }
}

export async function loadCompanies(): Promise<CompanyRow[] | null> {
  const supabase = await db();
  if (!supabase) return null;
  try {
    const result = await supabase.from('companies').select('id, name, slug, code, active, plan, trial_ends_at, subscription_ends_at, created_at').order('created_at', { ascending: false });
    let rows = result.data;
    if (result.error && result.error.code === '42703' && result.error.message.includes('subscription_ends_at')) {
      // Preserve the company list during rollout; add-on access itself remains locked.
      const fallback = await supabase.from('companies').select('id, name, slug, code, active, plan, trial_ends_at, created_at').order('created_at', { ascending: false });
      if (fallback.error || !fallback.data) return null;
      rows = fallback.data.map(row => ({ ...row, subscription_ends_at: null }));
    } else if (result.error) return null;
    if (!rows) return null;
    const [users, locations, reports, admins] = await Promise.all([
      supabase.from('users').select('company_id').not('company_id', 'is', null),
      supabase.from('locations').select('company_id'),
      supabase.from('reports').select('company_id'),
      supabase.from('company_admins').select('company_id')
    ]);
    if ([users, locations, reports, admins].some((result) => result.error)) return null;
    const count = (list: { company_id: string | null }[] | null, id: string) => (list ?? []).filter((r) => r.company_id === id).length;
    return rows.map((row) => ({
      id: row.id, name: row.name, slug: row.slug, code: row.code,
      active: row.active, plan: row.plan, trialEndsAt: row.trial_ends_at, subscriptionEndsAt: row.subscription_ends_at, createdAt: row.created_at,
      employees: count(users.data, row.id), locations: count(locations.data, row.id),
      reports: count(reports.data, row.id), admins: count(admins.data, row.id)
    }));
  } catch { return null; }
}

export async function loadCompanyAdmins(): Promise<CompanyAdminRow[] | null> {
  const supabase = await db();
  if (!supabase) return null;
  try {
    const { data: rows, error } = await supabase.from('company_admins').select('user_id, username, company_id, created_at').order('created_at', { ascending: false });
    if (error || !rows) return null;
    const { data: companies, error: companyError } = await supabase.from('companies').select('id, name');
    if (companyError || !companies) return null;
    const names = new Map((companies ?? []).map((c) => [c.id, c.name]));
    return rows.map((row) => ({ id: `${row.company_id}:${row.user_id}`, username: row.username ?? '—', companyName: names.get(row.company_id) ?? null, createdAt: row.created_at }));
  } catch { return null; }
}

export type CompanyAddonSetting = { company_id: string; feature: 'notification_engine' | 'salary_management'; enabled: boolean };
export async function loadCompanyAddons(): Promise<CompanyAddonSetting[] | null> {
  const supabase = await db();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from('company_addons').select('company_id, feature, enabled');
    return error ? null : data as CompanyAddonSetting[];
  } catch { return null; }
}
