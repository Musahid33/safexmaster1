import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { salaryAccess } from '@/lib/server/salary-auth';
import { privilegedClient } from '@/lib/server/supabase-auth';
import { SalaryReports } from '../SalaryReports';
import '../salary.css';

export const dynamic = 'force-dynamic';

function sixMonthFloor() {
  const date = new Date();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - 5);
  return `${date.toISOString().slice(0, 7)}-01`;
}

export default async function SalaryReportsPage() {
  const context = await requireAdminAccess();
  if (!context.activeCompanyId || !await salaryAccess(context.activeCompanyId, context.userId)) redirect('/salary-management/login');
  const db = privilegedClient();
  const [{ data: rows }, { data: employees }, { data: locations }] = await Promise.all([
    db.from('salary_payroll_records').select('id, employee_id, location_id, month_key, days_worked, earnings, deductions, net_pay, paid_on, status').eq('company_id', context.activeCompanyId).gte('month_key', sixMonthFloor()).order('month_key', { ascending: false }),
    db.from('users').select('id, display_name, employee_code').eq('company_id', context.activeCompanyId),
    db.from('locations').select('id, name').eq('company_id', context.activeCompanyId)
  ]);
  const employeeMap = new Map((employees ?? []).map(employee => [employee.id, { name: employee.display_name ?? '', code: employee.employee_code ?? '' }]));
  const locationMap = new Map((locations ?? []).map(location => [location.id, location.name]));
  return <main className="salary-dashboard">
    <header className="salary-topbar">
      <div><span className="salary-eyebrow">SAFEX · RESTRICTED WORKSPACE</span><strong>Salary Management</strong></div>
      <Link href="/salary-management" className="salary-signout">Back to dashboard</Link>
    </header>
    <div className="salary-dashboard-inner">
      <div className="salary-dashboard-heading">
        <div><span className="salary-eyebrow">PAYROLL REPORTS</span><h1>View Reports</h1><p>Review salary data uploaded from Excel for the last six months.</p></div>
        <span className="salary-six-month-note">Last 6 months only</span>
      </div>
      <SalaryReports rows={(rows ?? []).map(row => ({
        id: row.id, employeeId: employeeMap.get(row.employee_id)?.code || row.employee_id,
        employeeName: employeeMap.get(row.employee_id)?.name || 'Unknown employee',
        location: row.location_id ? locationMap.get(row.location_id) || 'Unknown location' : 'All locations',
        month: String(row.month_key).slice(0, 7), daysWorked: Number(row.days_worked ?? 0),
        netPay: Number(row.net_pay ?? 0), status: row.status ?? 'submitted'
      }))} />
    </div>
  </main>;
}
