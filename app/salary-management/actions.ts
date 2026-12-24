'use server';
import { createHmac } from 'node:crypto';
import { redirect } from 'next/navigation';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { addonEnabled } from '@/lib/server/addons';
import { privilegedClient } from '@/lib/server/supabase-auth';
import { clearSalaryCookies, salarySessionClient } from '@/lib/server/salary-auth';

export type SalaryLoginState = { error: string };
const failure = { error: 'Unable to sign in. Check your details or try again later.' };

export async function salaryLogin(_prev: SalaryLoginState, form: FormData): Promise<SalaryLoginState> {
  const company = await requireAdminAccess();
  const companyId = company.activeCompanyId;
  const username = String(form.get('username') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  if (!companyId || !await addonEnabled(companyId, 'salary_management')) return { error: 'Salary MNGT add-on is locked or unavailable.' };
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username) || !password || password.length > 1024) return failure;
  let authorized = false;
  try {
    const secret = process.env.AUTH_RATE_LIMIT_SECRET;
    if (!secret || secret.length < 32) return { error: 'Salary sign-in is not configured.' };
    const db = privilegedClient();
    const hash = (v: string) => createHmac('sha256', secret).update(v).digest('hex');
    for (const [bucket, max, seconds] of [['salary-login-global', 400, 60], [`salary:${companyId}:${username}`, 8, 900]] as const) {
      const { data, error } = await db.rpc('check_admin_login_limit', { p_bucket: hash(bucket), p_limit: max, p_window_seconds: seconds });
      if (error || data !== true) return failure;
    }
    const { data: account, error } = await db.from('salary_accounts').select('auth_user_id, login_email').eq('company_id', companyId).eq('username', username).eq('active', true).maybeSingle();
    if (error) return failure;
    const salary = await salarySessionClient();
    const { data: signed, error: signInError } = await salary.auth.signInWithPassword({ email: account?.login_email ?? 'not-an-account@invalid.example', password });
    if (signInError || !signed.user || !account || signed.user.id !== account.auth_user_id || signed.user.id === company.userId || !await addonEnabled(companyId, 'salary_management')) {
      if (signed.user) await salary.auth.signOut();
      return failure;
    }
    // Check assignment again after sign-in; disabling an account must immediately deny access.
    const { data: current, error: currentError } = await db.from('salary_accounts').select('auth_user_id').eq('company_id', companyId).eq('auth_user_id', signed.user.id).eq('active', true).maybeSingle();
    if (currentError || !current) { await salary.auth.signOut(); return failure; }
    authorized = true;
  } catch { return { error: 'Salary sign-in is temporarily unavailable.' }; }
  if (authorized) redirect('/salary-management');
  return failure;
}

export async function salarySignOut(): Promise<void> {
  try { await (await salarySessionClient()).auth.signOut(); } catch { /* No salary session available. */ }
  try { await clearSalaryCookies(); } catch { /* No local salary cookies available. */ }
  redirect('/salary-management/login');
}
