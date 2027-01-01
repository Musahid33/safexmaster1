'use server';
import { createHmac, randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireSuperAdminAccess } from '@/lib/server/super-admin-guard';
import { privilegedClient } from '@/lib/server/supabase-auth';
import { companyFromHost } from '@/lib/tenant-host';
import { companyPortalUrl } from '@/lib/company-url';
import { publicLogoUrl } from '@/lib/public-portal';

export type ActionState = { error: string; success: string };

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const EMPLOYEE_CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,31}$/;
const PIN_RE = /^\d{4}$/;

/** Onboard a new company: creates company + first location + first admin login. */
export async function onboardCompany(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSuperAdminAccess();
  const name = String(form.get('name') ?? '').trim();
  const slug = String(form.get('slug') ?? '').trim().toLowerCase();
  const code = String(form.get('code') ?? '').trim().toUpperCase();
  const locationName = String(form.get('location_name') ?? '').trim();
  const shortName = String(form.get('short_name') ?? '').trim();
  const logoUrl = String(form.get('logo_url') ?? '').trim();
  const adminUsername = String(form.get('admin_username') ?? '').trim().toLowerCase();
  const adminPassword = String(form.get('admin_password') ?? '');
  const employeesJson = String(form.get('employees_json') ?? '[]');
  if (!name || name.length > 120) return { error: 'Enter a valid company name.', success: '' };
  if (!slug || slug.length > 63 || !SLUG_RE.test(slug)) return { error: 'Slug must be lowercase letters, numbers and hyphens.', success: '' };
  if (!companyFromHost(`${slug}.localhost`)) return { error: 'This company slug is reserved.', success: '' };
  if (code && !/^[A-Z0-9]{2,20}$/.test(code)) return { error: 'Code must be 2–20 letters or numbers.', success: '' };
  if (shortName.length > 40) return { error: 'Short name must be at most 40 characters.', success: '' };
  if (logoUrl && (logoUrl.length > 2048 || !logoUrl.startsWith('https://') || !publicLogoUrl(logoUrl))) return { error: 'Enter a valid public HTTPS logo URL.', success: '' };
  if (!locationName || locationName.length > 120) return { error: 'Enter the first location name.', success: '' };
  if (!adminUsername || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(adminUsername)) return { error: 'Admin username must be 3-64 chars (a-z, 0-9, . _ -).', success: '' };
  if (adminPassword.length < 8 || adminPassword.length > 1024) return { error: 'Admin password must be at least 8 characters.', success: '' };
  let employeeRows: { name: string; employee_code: string; department?: string; passport_pin?: string }[] = [];
  try {
    const parsed = JSON.parse(employeesJson);
    if (!Array.isArray(parsed) || parsed.length > 500) return { error: 'Upload a maximum of 500 employees.', success: '' };
    employeeRows = parsed.map((row) => ({
      name: String(row?.name ?? '').trim(),
      employee_code: String(row?.employee_code ?? '').trim().toUpperCase(),
      department: String(row?.department ?? '').trim(),
      passport_pin: String(row?.passport_pin ?? '').trim()
    }));
    const codes = new Set<string>();
    for (const row of employeeRows) {
      if (row.name.length < 2 || row.name.length > 120 || !EMPLOYEE_CODE_RE.test(row.employee_code) || codes.has(row.employee_code) || (row.passport_pin && !PIN_RE.test(row.passport_pin))) {
        return { error: `Invalid employee row for ${row.employee_code || row.name || 'unknown employee'}. Check name, unique Employee ID and 4-digit PIN.`, success: '' };
      }
      codes.add(row.employee_code);
    }
  } catch { return { error: 'Employee CSV data could not be read.', success: '' }; }

  try {
    const supabase = privilegedClient();
    const { data: existing, error: lookupError } = await supabase.from('companies').select('id').eq('slug', slug).maybeSingle();
    if (lookupError) return { error: 'Could not check the company URL. Please try again.', success: '' };
    if (existing) return { error: `The company URL ${companyPortalUrl(slug)} is already in use. Choose another.`, success: '' };

    // Internal login identity only: username remains the company's login identifier.
    // There is no password recovery email until a verified real email flow is implemented.
    const email = `${randomUUID()}@${slug}.local`;
    const { data: authUser, error: authError } = await supabase.auth.admin.createUser({ email, password: adminPassword, email_confirm: true });
    if (authError || !authUser.user) return { error: 'Could not create the admin login. Please try again.', success: '' };
    const authId = authUser.user.id;
    const { data: companyId, error } = await supabase.rpc('provision_company_workspace', {
      p_name: name, p_slug: slug, p_code: code || null, p_location_name: locationName,
      p_auth_user_id: authId, p_admin_username: adminUsername, p_short_name: shortName || null, p_logo_url: logoUrl || null
    });
    if (error || !companyId) {
      // On ambiguous network failures the transaction may have committed: never delete a
      // potentially linked identity unless a successful lookup proves it is unlinked.
      const { data: linked, error: checkError } = await supabase.from('users').select('id').eq('auth_user_id', authId).maybeSingle();
      if (!checkError && !linked) {
        const cleanup = await supabase.auth.admin.deleteUser(authId);
        if (cleanup.error) console.error('[onboarding] orphan auth identity requires cleanup', authId);
      }
      if (checkError) console.error('[onboarding] provisioning outcome needs verification', authId);
      return { error: 'Onboarding could not be confirmed. Check the company list before retrying; database migration may be required.', success: '' };
    }
    let employeeCount = 0;
    if (employeeRows.length) {
      const { data: location, error: locationError } = await supabase.from('locations').select('id').eq('company_id', companyId).eq('name', locationName).maybeSingle();
      if (locationError || !location) return { error: 'Company was created, but the first location could not be loaded for employee import.', success: '' };
      const departmentIds = new Map<string, string>();
      for (const row of employeeRows) {
        if (!row.department) continue;
        const key = row.department.toLowerCase();
        if (departmentIds.has(key)) continue;
        const { data: existingDepartment, error: existingDepartmentError } = await supabase.from('departments').select('id').eq('company_id', companyId).eq('location_id', location.id).eq('name', row.department).maybeSingle();
        if (existingDepartmentError) return { error: 'Company was created, but an employee department could not be checked.', success: '' };
        const { data: department, error: departmentError } = existingDepartment
          ? { data: existingDepartment, error: null }
          : await supabase.from('departments').insert({ company_id: companyId, location_id: location.id, name: row.department }).select('id').maybeSingle();
        if (departmentError || !department) return { error: 'Company was created, but an employee department could not be created.', success: '' };
        departmentIds.set(key, department.id);
      }
      const secret = process.env.AUTH_RATE_LIMIT_SECRET;
      const records = employeeRows.map((row) => ({
        company_id: companyId,
        display_name: row.name,
        employee_code: row.employee_code,
        location_id: location.id,
        department_id: row.department ? departmentIds.get(row.department.toLowerCase()) ?? null : null,
        passport_pin_hash: row.passport_pin && secret ? createHmac('sha256', secret).update(`passport-pin:${row.passport_pin}`).digest('hex') : null
      }));
      const { error: employeeError } = await supabase.from('users').insert(records);
      if (employeeError) return { error: 'Company was created, but the employee import failed. Check duplicate Employee IDs.', success: '' };
      employeeCount = records.length;
    }
    revalidatePath('/super-admin/companies');
    revalidatePath('/super-admin/dashboard');
    return { error: '', success: `Company "${name}" onboarded with ${employeeCount} employee(s). Portal: ${companyPortalUrl(slug)} — admin username: ${adminUsername}. DNS and HTTPS must be configured before sharing. Password recovery is not connected.` };
  } catch {
    return { error: 'Onboarding service unavailable. Check the company list before retrying.', success: '' };
  }
}

export async function setCompanyActive(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSuperAdminAccess();
  const id = String(form.get('id') ?? '');
  const rawActive = String(form.get('active') ?? '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !['true', 'false'].includes(rawActive)) return { error: 'Invalid company or status.', success: '' };
  const active = rawActive === 'true';
  const supabase = await privilegedClient();
  const { data, error } = await supabase.from('companies').update({ active, status: active ? 'active' : 'suspended' }).eq('id', id).in('status', ['active', 'suspended']).select('id').maybeSingle();
  if (error || !data) return { error: 'Could not update the company.', success: '' };
  revalidatePath('/super-admin/companies');
  return { error: '', success: active ? 'Company activated.' : 'Company suspended.' };
}

/** Set the main subscription end; add-ons inherit this same end automatically. */
export async function setCompanyPlan(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSuperAdminAccess();
  const id = String(form.get('id') ?? '');
  const plan = String(form.get('plan') ?? 'trial');
  const expiry = String(form.get('subscription_end_date') ?? '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !['trial', 'starter', 'pro', 'enterprise'].includes(plan)) return { error: 'Invalid company or plan.', success: '' };
  if (expiry && (!/^\d{4}-\d{2}-\d{2}$/.test(expiry) || Number.isNaN(Date.parse(`${expiry}T00:00:00Z`)) || new Date(`${expiry}T00:00:00Z`).toISOString().slice(0, 10) !== expiry)) return { error: 'Invalid subscription end date.', success: '' };
  try {
    // End of the selected calendar day in India (UTC+05:30).
    const { data, error } = await privilegedClient().from('companies').update({ plan, subscription_ends_at: expiry ? `${expiry}T18:29:59.999Z` : null }).eq('id', id).select('id').maybeSingle();
    if (error || !data) return { error: 'Could not update the subscription.', success: '' };
  } catch { return { error: 'Subscription service is unavailable.', success: '' }; }
  revalidatePath('/super-admin/subscriptions'); revalidatePath('/company-admin', 'layout');
  return { error: '', success: 'Main subscription updated. Add-ons use the same end date.' };
}

export async function setCompanyAddon(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSuperAdminAccess();
  const id = String(form.get('id') ?? '');
  const feature = String(form.get('feature') ?? '');
  const rawEnabled = String(form.get('enabled') ?? '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !['notification_engine', 'salary_management'].includes(feature) || !['true', 'false'].includes(rawEnabled)) return { error: 'Invalid company or add-on.', success: '' };
  try {
    const { error } = await privilegedClient().from('company_addons').upsert({ company_id: id, feature, enabled: rawEnabled === 'true', updated_at: new Date().toISOString() }, { onConflict: 'company_id,feature' });
    if (error) return { error: 'Could not update add-on. Check that its database migration is applied.', success: '' };
  } catch { return { error: 'Add-on service is unavailable.', success: '' }; }
  revalidatePath('/super-admin/subscriptions'); revalidatePath('/company-admin', 'layout');
  return { error: '', success: rawEnabled === 'true' ? 'Enabled, subject to an active main subscription.' : 'Add-on disabled.' };
}

/** Salary user is a distinct Supabase Auth identity and only Super Admin may provision it. */
export async function createSalaryAccount(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSuperAdminAccess();
  const companyId = String(form.get('id') ?? '');
  const username = String(form.get('salary_username') ?? '').trim().toLowerCase();
  const password = String(form.get('salary_password') ?? '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(companyId) || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username) || password.length < 8 || password.length > 1024) return { error: 'Enter a valid salary username and password of at least 8 characters.', success: '' };
  try {
    const db = privilegedClient();
    const { data: company, error: companyError } = await db.from('companies').select('id').eq('id', companyId).maybeSingle();
    if (companyError || !company) return { error: 'Company was not found.', success: '' };
    const { data: existing, error: lookupError } = await db.from('salary_accounts').select('auth_user_id').eq('company_id', companyId).eq('username', username).maybeSingle();
    if (lookupError) return { error: 'Salary account setup unavailable. Check the database migration.', success: '' };
    if (existing) return { error: 'This salary username is already in use for this company.', success: '' };
    // Internal alias only. It is not a recovery mailbox; do not send password reset links to it.
    const email = `${randomUUID()}@salary.safex.cc.us`;
    const { data: user, error: authError } = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (authError || !user.user) return { error: 'Could not create a separate salary login.', success: '' };
    const authId = user.user.id;
    const result = await db.from('salary_accounts').insert({ company_id: companyId, auth_user_id: authId, username, login_email: email }).select('auth_user_id').maybeSingle();
    if (result.error || !result.data) {
      // If insertion outcome is ambiguous, never delete a potentially linked identity.
      const { data: linked, error: checkError } = await db.from('salary_accounts').select('auth_user_id').eq('auth_user_id', authId).maybeSingle();
      if (!checkError && !linked) {
        const cleanup = await db.auth.admin.deleteUser(authId);
        if (cleanup.error) console.error('[salary-account] unlinked identity requires cleanup', authId);
      }
      if (checkError) console.error('[salary-account] provisioning outcome requires verification', authId);
      return { error: 'Salary account creation could not be confirmed. Check before retrying.', success: '' };
    }
    return { error: '', success: `Salary username ${username} created. Share its password securely; recovery is not connected.` };
  } catch { return { error: 'Salary account service is unavailable. Check before retrying.', success: '' }; }
}

/** Read and update only public branding; private company contact information is not changed. */
export async function getCompanyBranding(id: string): Promise<{ shortName: string; logoUrl: string } | null> {
  await requireSuperAdminAccess();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  try {
    const { data, error } = await privilegedClient().from('company_settings').select('short_name, logo_url').eq('company_id', id).maybeSingle();
    return error || !data ? null : { shortName: data.short_name ?? '', logoUrl: data.logo_url ?? '' };
  } catch { return null; }
}

export async function updateCompanyBranding(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSuperAdminAccess();
  const id = String(form.get('id') ?? '');
  const shortName = String(form.get('short_name') ?? '').trim();
  const logoUrl = String(form.get('logo_url') ?? '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { error: 'Invalid company.', success: '' };
  if (shortName.length > 40) return { error: 'Short name must be at most 40 characters.', success: '' };
  if (logoUrl && (logoUrl.length > 2048 || !logoUrl.startsWith('https://') || !publicLogoUrl(logoUrl))) return { error: 'Enter a valid HTTPS logo URL.', success: '' };
  try {
    const { data, error } = await privilegedClient().from('company_settings').update({ short_name: shortName || null, logo_url: logoUrl || null }).eq('company_id', id).select('company_id').maybeSingle();
    if (error || !data) return { error: 'Could not update branding. Check the company and database migration.', success: '' };
  } catch { return { error: 'Branding service is unavailable.', success: '' }; }
  revalidatePath('/super-admin/companies');
  revalidatePath('/company-admin', 'layout');
  return { error: '', success: 'Branding saved. Public portal changes may require a refresh.' };
}
