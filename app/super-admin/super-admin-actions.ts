'use server';
import { revalidatePath } from 'next/cache';
import { requireSuperAdminAccess } from '@/lib/server/super-admin-guard';
import { privilegedClient } from '@/lib/server/supabase-auth';
import { companyFromHost } from '@/lib/tenant-host';

export type ActionState = { error: string; success: string };

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Onboard a new company: creates company + first location + first admin login. */
export async function onboardCompany(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSuperAdminAccess();
  const name = String(form.get('name') ?? '').trim();
  const slug = String(form.get('slug') ?? '').trim().toLowerCase();
  const code = String(form.get('code') ?? '').trim().toUpperCase();
  const locationName = String(form.get('location_name') ?? '').trim();
  const adminUsername = String(form.get('admin_username') ?? '').trim().toLowerCase();
  const adminPassword = String(form.get('admin_password') ?? '');
  if (!name || name.length > 120) return { error: 'Enter a valid company name.', success: '' };
  if (!slug || slug.length > 100 || !SLUG_RE.test(slug)) return { error: 'Slug must be lowercase letters, numbers and hyphens.', success: '' };
  if (!companyFromHost(`${slug}.localhost`)) return { error: 'This company slug is reserved.', success: '' };
  if (code && (code.length > 20 || !/^[A-Z0-9]+$/.test(code))) return { error: 'Code must be letters/numbers, max 20 chars.', success: '' };
  if (!adminUsername || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(adminUsername)) return { error: 'Admin username must be 3-64 chars (a-z, 0-9, . _ -).', success: '' };
  if (adminPassword.length < 8) return { error: 'Admin password must be at least 8 characters.', success: '' };

  const supabase = await privilegedClient();
  const { data: existing } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
  if (existing) return { error: `A company with slug "${slug}" already exists.`, success: '' };

  const { data: company, error: companyError } = await supabase.from('companies')
    .insert({ name, slug, code: code || null, plan: 'trial', active: true, trial_ends_at: new Date(Date.now() + 30 * 86400000).toISOString() })
    .select('id').single();
  if (companyError || !company) return { error: 'Could not create the company. Please try again.', success: '' };

  if (locationName) {
    await supabase.from('locations').insert({ company_id: company.id, name: locationName });
  }

  const email = `${adminUsername}@${slug}.local`;
  const { data: authUser, error: authError } = await supabase.auth.admin.createUser({ email, password: adminPassword, email_confirm: true });
  if (authError || !authUser.user) {
    await supabase.from('companies').delete().eq('id', company.id);
    return { error: 'Could not create the admin login. Please try again.', success: '' };
  }
  const { data: profile, error: profileError } = await supabase.from('users')
    .insert({ company_id: company.id, auth_user_id: authUser.user.id, display_name: name + ' Admin', employee_code: 'ADMIN', active: true })
    .select('id').single();
  if (profileError || !profile) {
    await supabase.auth.admin.deleteUser(authUser.user.id);
    await supabase.from('companies').delete().eq('id', company.id);
    return { error: 'Could not create the admin profile. Please try again.', success: '' };
  }
  const { error: adminError } = await supabase.from('company_admins').insert({ company_id: company.id, user_id: profile.id, username: adminUsername });
  if (adminError) {
    await supabase.auth.admin.deleteUser(authUser.user.id);
    await supabase.from('companies').delete().eq('id', company.id);
    return { error: 'Username already taken. Company was not created.', success: '' };
  }
  revalidatePath('/super-admin/companies');
  return { error: '', success: `Company "${name}" onboarded. Portal: ${slug}.yourapp.com — admin login: ${adminUsername}` };
}

export async function setCompanyActive(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSuperAdminAccess();
  const id = String(form.get('id') ?? '');
  const active = form.get('active') === 'true';
  if (!id) return { error: 'Missing company.', success: '' };
  const supabase = await privilegedClient();
  const { error } = await supabase.from('companies').update({ active }).eq('id', id);
  if (error) return { error: 'Could not update the company.', success: '' };
  revalidatePath('/super-admin/companies');
  return { error: '', success: active ? 'Company activated.' : 'Company suspended.' };
}

export async function setCompanyPlan(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSuperAdminAccess();
  const id = String(form.get('id') ?? '');
  const plan = String(form.get('plan') ?? 'trial');
  const days = Number(form.get('extend_days') ?? 0);
  if (!id || !['trial', 'starter', 'pro', 'enterprise'].includes(plan)) return { error: 'Invalid plan.', success: '' };
  const supabase = await privilegedClient();
  const update: Record<string, unknown> = { plan };
  if (days > 0 && days <= 3650) update.trial_ends_at = new Date(Date.now() + days * 86400000).toISOString();
  const { error } = await supabase.from('companies').update(update).eq('id', id);
  if (error) return { error: 'Could not update the subscription.', success: '' };
  revalidatePath('/super-admin/subscriptions');
  return { error: '', success: 'Subscription updated.' };
}
