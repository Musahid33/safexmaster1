import { NextResponse } from 'next/server';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { salaryAccess } from '@/lib/server/salary-auth';
import { privilegedClient } from '@/lib/server/supabase-auth';
import { salarySlipFileName, salarySlipPdf, type SalarySlipLine } from '@/lib/salary-slip';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const context = await requireAdminAccess();
  if (!context.activeCompanyId || !await salaryAccess(context.activeCompanyId, context.userId)) return new NextResponse('Unauthorized', { status: 401 });
  const url = new URL(request.url);
  const employeeCode = String(url.searchParams.get('employee_id') ?? '').trim();
  const month = String(url.searchParams.get('month') ?? '').trim();
  if (!employeeCode || !/^\d{4}-\d{2}$/.test(month)) return new NextResponse('Employee ID and month are required.', { status: 400 });
  const db = privilegedClient();
  const { data: employee } = await db.from('users').select('id, display_name, employee_code, department_id, location_id').eq('company_id', context.activeCompanyId).eq('employee_code', employeeCode).maybeSingle();
  if (!employee) return new NextResponse('Employee ID not found.', { status: 404 });
  const { data: payroll } = await db.from('salary_payroll_records').select('days_worked, earnings, deductions, net_pay, paid_on, status, month_key').eq('company_id', context.activeCompanyId).eq('employee_id', employee.id).eq('month_key', `${month}-01`).maybeSingle();
  if (!payroll) return new NextResponse('No salary record exists for this employee and month.', { status: 404 });
  const { data: company } = await db.from('companies').select('name').eq('id', context.activeCompanyId).maybeSingle();
  const earnings = (Array.isArray(payroll.earnings) ? payroll.earnings : []) as SalarySlipLine[];
  const deductions = (Array.isArray(payroll.deductions) ? payroll.deductions : []) as SalarySlipLine[];
  const document = {
    companyName: company?.name ?? 'Company',
    siteName: 'Company location',
    employeeName: employee.display_name ?? employeeCode,
    employeeNo: employee.employee_code ?? employeeCode,
    designation: '',
    department: '',
    monthLabel: new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`)),
    status: payroll.status ?? 'submitted',
    paidOn: payroll.paid_on ?? undefined,
    slip: { daysWorked: Number(payroll.days_worked ?? 0), earnings, deductionLines: deductions, netPay: Number(payroll.net_pay ?? 0) }
  };
  const blob = salarySlipPdf(document);
  return new NextResponse(await blob.arrayBuffer(), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${salarySlipFileName(document)}"` }
  });
}
