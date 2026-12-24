import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { privilegedClient } from './supabase-auth';
import { addonEnabled } from './addons';

/** Distinct cookie storage prevents Salary MNGT login from replacing the company admin session. */
export async function salarySessionClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Salary authentication is not configured');
  const store = await cookies();
  const project = new URL(url).hostname.split('.')[0];
  if (!/^[a-z0-9]+$/.test(project)) throw new Error('Invalid project');
  return createServerClient(url, key, { cookieOptions: { name: `sb-${project}-salary-auth-token` }, cookies: {
    getAll: () => store.getAll(),
    setAll: (items) => { for (const { name, value, options } of items) store.set(name, value, { ...options, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' }); }
  }});
}

/** Clear all chunks even if the remote sign-out call fails. Server actions only. */
export async function clearSalaryCookies() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return;
  const project = new URL(url).hostname.split('.')[0];
  if (!/^[a-z0-9]+$/.test(project)) return;
  const prefix = `sb-${project}-salary-auth-token`;
  const store = await cookies();
  for (const cookie of store.getAll()) if (cookie.name === prefix || cookie.name.startsWith(`${prefix}.`)) store.delete(cookie.name);
}

/** Requires a separate salary identity and re-checks the add-on and company on every request. */
export async function salaryAccess(companyId: string | null, companyAdminAuthId: string): Promise<boolean> {
  if (!companyId || !await addonEnabled(companyId, 'salary_management')) return false;
  try {
    const { data, error } = await (await salarySessionClient()).auth.getUser();
    if (error || !data.user || data.user.id === companyAdminAuthId) return false;
    const account = await privilegedClient().from('salary_accounts').select('auth_user_id').eq('company_id', companyId).eq('auth_user_id', data.user.id).eq('active', true).maybeSingle();
    return !account.error && !!account.data;
  } catch { return false; }
}
