import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { salaryAccess } from '@/lib/server/salary-auth';
import { privilegedClient } from '@/lib/server/supabase-auth';
import { PayrollEmployeeMaster } from '../PayrollEmployeeMaster';
import '../salary.css';

export const dynamic = 'force-dynamic';

export default async function PayrollEmployeesPage() {
  const context = await requireAdminAccess();
  if (!context.activeCompanyId || !await salaryAccess(context.activeCompanyId, context.userId)) redirect('/salary-management/login');
  const { data: employees } = await privilegedClient()
    .from('users')
    .select('id, display_name, employee_code, active, department_id, location_id')
    .eq('company_id', context.activeCompanyId)
    .order('display_name');
  return <main className="salary-dashboard">
    <header className="salary-topbar">
      <div><span className="salary-eyebrow">SAFEX · RESTRICTED WORKSPACE</span><strong>Salary Management</strong></div>
      <Link href="/salary-management" className="salary-signout">Back to dashboard</Link>
    </header>
    <div className="salary-dashboard-inner">
      <div className="salary-dashboard-heading">
        <div><span className="salary-eyebrow">PAYROLL SETUP</span><h1>Employee Master List (Payroll)</h1><p>Maintain the employee IDs used for monthly salary uploads and salary slips.</p></div>
        <span className="salary-secure-badge">Employee ID required</span>
      </div>
      <PayrollEmployeeMaster employees={(employees ?? []).map(employee => ({ id: employee.id, name: employee.display_name ?? 'Unnamed employee', code: employee.employee_code ?? '', active: employee.active }))} />
    </div>
  </main>;
}
