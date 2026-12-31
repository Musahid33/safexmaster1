'use server';

import { revalidatePath } from 'next/cache';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { salaryAccess } from '@/lib/server/salary-auth';
import { privilegedClient } from '@/lib/server/supabase-auth';

export type SalaryImportState = { error: string; success: string; imported: number };
type Line = { head: string; amount: number };
type ImportRow = { employeeId: string; daysWorked: number; earnings: Line[]; deductions: Line[]; netPay: number; paidOn?: string };

const empty: SalaryImportState = { error: '', success: '', imported: 0 };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const month = /^\d{4}-\d{2}$/;
const validLines = (value: unknown): Line[] => Array.isArray(value)
  ? value.slice(0, 40).map((line) => ({ head: String(line?.head ?? '').trim().slice(0, 80), amount: Number(line?.amount ?? 0) })).filter((line) => line.head && Number.isFinite(line.amount) && line.amount >= 0)
  : [];

function sixMonthFloor() {
  const date = new Date();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - 5);
  return date.toISOString().slice(0, 7);
}

async function authorized() {
  const context = await requireAdminAccess();
  if (!context.activeCompanyId || !await salaryAccess(context.activeCompanyId, context.userId)) return null;
  return { companyId: context.activeCompanyId, db: privilegedClient() };
}

export async function importSalaryMonth(_previous: SalaryImportState, form: FormData): Promise<SalaryImportState> {
  const access = await authorized();
  if (!access) return { ...empty, error: 'Salary access is required.' };
  const monthKey = String(form.get('month') ?? '').trim();
  const locationId = String(form.get('location_id') ?? '').trim();
  if (!month.test(monthKey) || monthKey < sixMonthFloor()) return { ...empty, error: 'Only the current month and previous five months can be uploaded.' };
  if (locationId && !uuid.test(locationId)) return { ...empty, error: 'Invalid location.' };
  let rows: ImportRow[];
  try { rows = JSON.parse(String(form.get('rows') ?? '[]')); } catch { return { ...empty, error: 'The uploaded file could not be read.' }; }
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 5000) return { ...empty, error: 'Upload between 1 and 5,000 salary rows.' };
  const employeeIds = rows.map((row) => row.employeeId).filter((id) => uuid.test(id));
  const { data: employees, error: employeeError } = await access.db.from('users').select('id').eq('company_id', access.companyId).in('id', employeeIds);
  if (employeeError) return { ...empty, error: 'Could not validate employee IDs.' };
  const allowed = new Set((employees ?? []).map((employee) => employee.id));
  const records = rows.filter((row) => allowed.has(row.employeeId)).map((row) => ({
    company_id: access.companyId, employee_id: row.employeeId, location_id: locationId || null, month_key: `${monthKey}-01`,
    days_worked: Number.isFinite(row.daysWorked) ? Math.max(0, row.daysWorked) : 0,
    earnings: validLines(row.earnings), deductions: validLines(row.deductions),
    net_pay: Number.isFinite(row.netPay) ? Math.max(0, row.netPay) : 0,
    paid_on: row.paidOn || null, status: 'submitted'
  }));
  if (!records.length) return { ...empty, error: 'No uploaded rows matched the Master Employee IDs.' };
  const { error } = await access.db.from('salary_payroll_records').upsert(records, { onConflict: 'company_id,employee_id,month_key' });
  if (error) return { ...empty, error: 'Salary rows could not be saved.' };
  await access.db.from('salary_payroll_records').delete().eq('company_id', access.companyId).lt('month_key', `${sixMonthFloor()}-01`);
  revalidatePath('/salary-management');
  return { ...empty, imported: records.length, success: `${records.length} salary row(s) saved for ${monthKey}.` };
}

export async function saveSalaryTemplate(_previous: { error: string; success: string }, form: FormData) {
  const access = await authorized();
  if (!access) return { error: 'Salary access is required.', success: '' };
  const name = String(form.get('name') ?? '').trim().slice(0, 100);
  let layout: unknown;
  try { layout = JSON.parse(String(form.get('layout') ?? '{}')); } catch { return { error: 'Invalid salary slip design.', success: '' }; }
  if (!name) return { error: 'Template name is required.', success: '' };
  await access.db.from('salary_slip_templates').update({ active: false }).eq('company_id', access.companyId);
  const { error } = await access.db.from('salary_slip_templates').insert({ company_id: access.companyId, name, layout, active: true });
  if (error) return { error: 'Salary slip design could not be saved.', success: '' };
  revalidatePath('/salary-management');
  return { error: '', success: 'Salary slip design saved.' };
}

export async function savePayrollEmployeeId(_previous: { error: string; success: string }, form: FormData) {
  const access = await authorized();
  if (!access) return { error: 'Salary access is required.', success: '' };
  const employeeId = String(form.get('employee_id') ?? '').trim();
  const code = String(form.get('employee_code') ?? '').trim().toUpperCase();
  if (!employeeId || !code || !/^[A-Z0-9][A-Z0-9-]{1,31}$/.test(code)) {
    return { error: 'A valid Employee ID is required.', success: '' };
  }
  const { error } = await access.db.from('users').update({ employee_code: code }).eq('company_id', access.companyId).eq('id', employeeId);
  if (error) return { error: 'Employee ID could not be saved. It may already be in use.', success: '' };
  revalidatePath('/salary-management/employees');
  revalidatePath('/salary-management');
  return { error: '', success: 'Employee ID saved.' };
}
