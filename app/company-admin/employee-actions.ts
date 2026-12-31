'use server';
import { createHmac } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { privilegedClient } from '@/lib/server/supabase-auth';
import { loadEmployeePassport, type EmployeePassport } from '@/lib/server/employees';

export type EmployeeFormState = { error: string; success: string };
export type BulkImportState = { error: string; added: number; failures: { line: number; code: string; reason: string }[] };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,31}$/;
const HTTPS_RE = /^https:\/\/[^\s]+$/i;
const PIN_RE = /^\d{4}$/;
const MAX_BULK_ROWS = 200;

function validName(name: string) { return name.length >= 2 && name.length <= 120; }
function pinHash(pin: string) {
  const secret = process.env.AUTH_RATE_LIMIT_SECRET;
  return secret && secret.length >= 32 ? createHmac('sha256', secret).update(`passport-pin:${pin}`).digest('hex') : null;
}

export async function addEmployee(_previous: EmployeeFormState, form: FormData): Promise<EmployeeFormState> {
  const context = await requireAdminAccess();
  if (!context.activeCompanyId) return { error: 'Company is not connected yet.', success: '' };

  const name = String(form.get('name') ?? '').trim();
  const code = String(form.get('code') ?? '').trim().toUpperCase();
  const locationId = String(form.get('location_id') ?? '').trim();
  const departmentId = String(form.get('department_id') ?? '').trim();
  const photoUrl = String(form.get('photo_url') ?? '').trim();
  const passportPin = String(form.get('passport_pin') ?? '').trim();

  if (!validName(name)) return { error: 'Enter the employee\'s full name.', success: '' };
  if (!CODE_RE.test(code)) return { error: 'Employee code: 2–32 characters, letters/numbers/dash only.', success: '' };
  if (locationId && !UUID_RE.test(locationId)) return { error: 'Invalid location.', success: '' };
  if (departmentId && !UUID_RE.test(departmentId)) return { error: 'Invalid department.', success: '' };
  if (photoUrl && (!HTTPS_RE.test(photoUrl) || photoUrl.length > 2000)) return { error: 'Photo URL must be a valid HTTPS URL.', success: '' };
  if (!PIN_RE.test(passportPin)) return { error: 'Passport PIN must be exactly 4 digits.', success: '' };
  const passportPinHash = pinHash(passportPin);
  if (!passportPinHash) return { error: 'Passport PIN security is not configured.', success: '' };

  try {
    const db = privilegedClient();
    const { error } = await db.from('users').insert({
      company_id: context.activeCompanyId,
      display_name: name,
      employee_code: code,
      location_id: locationId || null,
       department_id: departmentId || null,
       passport_photo_url: photoUrl || null,
       passport_pin_hash: passportPinHash
    });
    if (error) {
      if (error.code === '23505') return { error: `Employee code ${code} already exists.`, success: '' };
      return { error: 'Could not add the employee. Please try again.', success: '' };
    }
  } catch { return { error: 'Service is not available right now. Please try again later.', success: '' }; }

  revalidatePath('/company-admin/employees');
  return { error: '', success: `${name} (${code}) added.` };
}

/** Update only the selected employee in the verified admin's company. */
export async function updateEmployeeDetails(_previous: EmployeeFormState, form: FormData): Promise<EmployeeFormState> {
  const context = await requireAdminAccess();
  const id = String(form.get('id') ?? '').trim();
  const name = String(form.get('name') ?? '').trim();
  const code = String(form.get('code') ?? '').trim().toUpperCase();
  const locationId = String(form.get('location_id') ?? '').trim();
  const departmentId = String(form.get('department_id') ?? '').trim();
  const photoUrl = String(form.get('photo_url') ?? '').trim();
  const passportPin = String(form.get('passport_pin') ?? '').trim();
  if (!context.activeCompanyId || !UUID_RE.test(id)) return { error: 'Invalid employee.', success: '' };
  if (!validName(name)) return { error: "Enter the employee's full name.", success: '' };
  if (!CODE_RE.test(code)) return { error: 'Employee code: 2–32 characters, letters/numbers/dash only.', success: '' };
  if (locationId && !UUID_RE.test(locationId)) return { error: 'Invalid location.', success: '' };
  if (departmentId && !UUID_RE.test(departmentId)) return { error: 'Invalid department.', success: '' };
  if (photoUrl && (!HTTPS_RE.test(photoUrl) || photoUrl.length > 2000)) return { error: 'Photo URL must be a valid HTTPS URL.', success: '' };
  if (!PIN_RE.test(passportPin)) return { error: 'Passport PIN must be exactly 4 digits.', success: '' };
  const passportPinHash = pinHash(passportPin);
  if (!passportPinHash) return { error: 'Passport PIN security is not configured.', success: '' };
  try {
    const { data, error } = await privilegedClient().from('users')
      .update({ display_name: name, employee_code: code, location_id: locationId || null, department_id: departmentId || null, passport_photo_url: photoUrl || null, passport_pin_hash: passportPinHash })
      .eq('company_id', context.activeCompanyId).eq('id', id).select('id').maybeSingle();
    if (error?.code === '23505') return { error: 'Employee code already exists.', success: '' };
    if (error || !data) return { error: 'Employee not found or could not be updated.', success: '' };
  } catch { return { error: 'Service is not available right now. Please try again later.', success: '' }; }
  revalidatePath('/company-admin/employees');
  revalidatePath('/company-admin/employee-passport');
  return { error: '', success: 'Employee details updated.' };
}

export async function setEmployeeActive(form: FormData): Promise<void> {
  const context = await requireAdminAccess();
  const id = String(form.get('id') ?? '');
  const active = form.get('active') === 'true';
  if (!context.activeCompanyId || !UUID_RE.test(id)) return;
  try {
    const db = privilegedClient();
    await db.from('users').update({ active }).eq('company_id', context.activeCompanyId).eq('id', id);
  } catch { /* Leave the row unchanged when the service is unavailable. */ }
  revalidatePath('/company-admin/employees');
}

export async function transferEmployee(_previous: EmployeeFormState, form: FormData): Promise<EmployeeFormState> {
  const context = await requireAdminAccess();
  if (!context.activeCompanyId) return { error: 'Company is not connected yet.', success: '' };
  const id = String(form.get('id') ?? '').trim();
  const locationId = String(form.get('location_id') ?? '').trim();
  const departmentId = String(form.get('department_id') ?? '').trim();
  if (!UUID_RE.test(id)) return { error: 'Invalid employee.', success: '' };
  if (locationId && !UUID_RE.test(locationId)) return { error: 'Invalid location.', success: '' };
  if (departmentId && !UUID_RE.test(departmentId)) return { error: 'Invalid department.', success: '' };

  try {
    const db = privilegedClient();
    const { error } = await db.from('users')
      .update({ location_id: locationId || null, department_id: departmentId || null })
      .eq('company_id', context.activeCompanyId).eq('id', id);
    if (error) return { error: 'Could not transfer the employee. Please try again.', success: '' };
  } catch { return { error: 'Service is not available right now. Please try again later.', success: '' }; }

  revalidatePath('/company-admin/employees');
  return { error: '', success: 'Employee transferred.' };
}

export async function setEmployeeArchived(form: FormData): Promise<void> {
  const context = await requireAdminAccess();
  const id = String(form.get('id') ?? '');
  const archived = form.get('archived') === 'true';
  if (!context.activeCompanyId || !UUID_RE.test(id)) return;
  try {
    const db = privilegedClient();
    await db.from('users').update({ archived_at: archived ? new Date().toISOString() : null })
      .eq('company_id', context.activeCompanyId).eq('id', id);
  } catch { /* Leave the row unchanged when the service is unavailable. */ }
  revalidatePath('/company-admin/employees');
}

/** Hard delete is intentionally restricted to the company and is only offered from the master list. */
export async function deleteEmployee(form: FormData): Promise<void> {
  const context = await requireAdminAccess();
  const id = String(form.get('id') ?? '');
  if (!context.activeCompanyId || !UUID_RE.test(id)) return;
  try {
    await privilegedClient().from('users').delete().eq('company_id', context.activeCompanyId).eq('id', id);
  } catch { /* Keep the employee when the database rejects a referenced row. */ }
  revalidatePath('/company-admin/employees');
  revalidatePath('/company-admin/employee-passport');
}

export type BulkRow = { name: string; code: string; location: string; department: string };

/** Read-only passport data for the admin view. */
export async function getEmployeePassport(id: string): Promise<EmployeePassport | null> {
  const context = await requireAdminAccess();
  if (!UUID_RE.test(id)) return null;
  return loadEmployeePassport(context.activeCompanyId, id);
}

export async function bulkAddEmployees(rows: BulkRow[]): Promise<BulkImportState> {
  const context = await requireAdminAccess();
  const empty = { error: '', added: 0, failures: [] as BulkImportState['failures'] };
  if (!context.activeCompanyId) return { ...empty, error: 'Company is not connected yet.' };
  if (!Array.isArray(rows) || rows.length === 0) return { ...empty, error: 'No rows to import.' };
  if (rows.length > MAX_BULK_ROWS) return { ...empty, error: `Too many rows — import at most ${MAX_BULK_ROWS} at a time.` };

  try {
    const db = privilegedClient();
    const [locationsResult, departmentsResult] = await Promise.all([
      db.from('locations').select('id, name').eq('company_id', context.activeCompanyId).eq('active', true),
      db.from('departments').select('id, name').eq('company_id', context.activeCompanyId)
    ]);
    if (locationsResult.error || departmentsResult.error) return { ...empty, error: 'Service is not available right now.' };
    const locationByName = new Map((locationsResult.data ?? []).map((l: { id: string; name: string }) => [l.name.trim().toLowerCase(), l.id]));
    const departmentByName = new Map((departmentsResult.data ?? []).map((d: { id: string; name: string }) => [d.name.trim().toLowerCase(), d.id]));

    const failures: BulkImportState['failures'] = [];
    let added = 0;
    const seenCodes = new Set<string>();
    for (const [index, row] of rows.entries()) {
      const line = index + 1;
      const name = String(row.name ?? '').trim();
      const code = String(row.code ?? '').trim().toUpperCase();
      const location = String(row.location ?? '').trim();
      const department = String(row.department ?? '').trim();
      if (!validName(name)) { failures.push({ line, code: code || '—', reason: 'Name is missing or too short.' }); continue; }
      if (!CODE_RE.test(code)) { failures.push({ line, code: code || '—', reason: 'Invalid employee code.' }); continue; }
      if (seenCodes.has(code)) { failures.push({ line, code, reason: 'Duplicate code inside the import.' }); continue; }
      seenCodes.add(code);
      const locationId = location ? locationByName.get(location.toLowerCase()) : null;
      if (location && !locationId) { failures.push({ line, code, reason: `Unknown location "${location}".` }); continue; }
      const departmentId = department ? departmentByName.get(department.toLowerCase()) : null;
      if (department && !departmentId) { failures.push({ line, code, reason: `Unknown department "${department}".` }); continue; }

      const { error } = await db.from('users').insert({
        company_id: context.activeCompanyId,
        display_name: name,
        employee_code: code,
        location_id: locationId ?? null,
        department_id: departmentId ?? null
      });
      if (error) {
        failures.push({ line, code, reason: error.code === '23505' ? 'Employee code already exists.' : 'Could not add this row.' });
        continue;
      }
      added += 1;
    }
    if (added > 0) revalidatePath('/company-admin/employees');
    return { error: '', added, failures };
  } catch { return { ...empty, error: 'Service is not available right now. Please try again later.' }; }
}

/** CSV updates use the existing code as an identifier; they never create employees or change codes. */
export async function bulkUpdateEmployeeNames(rows: { code: string; name: string }[]): Promise<{ error: string; updated: number; failures: { line: number; code: string; reason: string }[] }> {
  const context = await requireAdminAccess();
  const result = { error: '', updated: 0, failures: [] as { line: number; code: string; reason: string }[] };
  if (!context.activeCompanyId) return { ...result, error: 'Company is not connected yet.' };
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_BULK_ROWS) return { ...result, error: `Provide 1–${MAX_BULK_ROWS} rows.` };
  const codes = new Map<string, number>();
  for (const row of rows) {
    const code = typeof row?.code === 'string' ? row.code.trim().toUpperCase() : '';
    codes.set(code, (codes.get(code) ?? 0) + 1);
  }
  try {
    const db = privilegedClient();
    for (const [index, row] of rows.entries()) {
      const code = typeof row?.code === 'string' ? row.code.trim().toUpperCase() : '';
      const name = typeof row?.name === 'string' ? row.name.trim() : '';
      let reason = '';
      if (!CODE_RE.test(code)) reason = 'Invalid employee code.';
      else if ((codes.get(code) ?? 0) > 1) reason = 'Duplicate code in file; no matching rows updated.';
      else if (!validName(name)) reason = 'Invalid name.';
      if (reason) { result.failures.push({ line: index + 2, code, reason }); continue; }
      const { data, error } = await db.from('users').update({ display_name: name })
        .eq('company_id', context.activeCompanyId).eq('employee_code', code).select('id').maybeSingle();
      if (error || !data) result.failures.push({ line: index + 2, code, reason: error ? 'Update failed.' : 'Employee code not found.' });
      else result.updated++;
    }
    if (result.updated) { revalidatePath('/company-admin/employees'); revalidatePath('/company-admin/employee-passport'); }
    return result;
  } catch { return { ...result, error: 'Service unavailable. Some earlier rows may have been updated; review results before retrying.' }; }
}

/** These fields are admin-only. Employee personal records are not modified here. */
export async function updatePassportDetails(_previous: EmployeeFormState, form: FormData): Promise<EmployeeFormState> {
  const context = await requireAdminAccess();
  const id = String(form.get('id') ?? '').trim();
  const designation = String(form.get('designation') ?? '').trim();
  const skillGrade = String(form.get('skill_grade') ?? '').trim();
  const validUntil = String(form.get('valid_until') ?? '').trim();
  const photoUrl = String(form.get('photo_url') ?? '').trim();
  if (!context.activeCompanyId || !UUID_RE.test(id)) return { error: 'Invalid employee.', success: '' };
  if (designation.length > 120 || skillGrade.length > 80) return { error: 'Passport fields are too long.', success: '' };
  if (photoUrl && (!HTTPS_RE.test(photoUrl) || photoUrl.length > 2000)) return { error: 'Photo URL must be a valid HTTPS URL.', success: '' };
  if (validUntil && (!/^\d{4}-\d{2}-\d{2}$/.test(validUntil) || Number.isNaN(Date.parse(validUntil)) || new Date(validUntil).toISOString().slice(0, 10) !== validUntil)) return { error: 'Invalid validity date.', success: '' };
  try {
    const { data, error } = await privilegedClient().from('users').update({
       passport_designation: designation || null, passport_skill_grade: skillGrade || null, passport_valid_until: validUntil || null, passport_photo_url: photoUrl || null
    }).eq('company_id', context.activeCompanyId).eq('id', id).select('id').maybeSingle();
    if (error || !data) return { error: 'Could not update passport. Check that the database is ready and the employee exists.', success: '' };
  } catch { return { error: 'Service is not available right now.', success: '' }; }
  revalidatePath('/company-admin/employee-passport');
  return { error: '', success: 'Passport details updated.' };
}
