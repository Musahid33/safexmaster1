import { redirect } from 'next/navigation';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { salaryAccess } from '@/lib/server/salary-auth';
import { salarySignOut } from './actions';
import { SalaryDashboard } from './SalaryDashboard';
import { privilegedClient } from '@/lib/server/supabase-auth';
import './salary.css';

export const dynamic = 'force-dynamic';
export default async function SalaryManagement() {
  const context = await requireAdminAccess();
  if (!await salaryAccess(context.activeCompanyId, context.userId)) redirect('/salary-management/login');
  const db = privilegedClient();
  const [{ data: employees }, { data: locations }, { data: company }] = await Promise.all([
    db.from('users').select('id, employee_code, display_name').eq('company_id', context.activeCompanyId).eq('active', true).order('display_name'),
    db.from('locations').select('id, name').eq('company_id', context.activeCompanyId).order('name'),
    db.from('companies').select('name, logo_url').eq('id', context.activeCompanyId).maybeSingle()
  ]);
  return <main className="salary-dashboard">
    <header className="salary-topbar">
      <div><span className="salary-eyebrow">SAFEX · RESTRICTED WORKSPACE</span><strong>Salary Management</strong></div>
      <form action={salarySignOut}><button type="submit" className="salary-signout">Sign out</button></form>
    </header>
    <div className="salary-dashboard-inner">
      <div className="salary-dashboard-heading">
        <div><span className="salary-eyebrow">PAYROLL OVERVIEW</span><h1>Salary Dashboard</h1><p>Manage payroll information and salary records for your company.</p></div>
        <span className="salary-secure-badge">Separate login verified</span>
      </div>
      <section className="salary-stat-grid" aria-label="Payroll summary">
        {[
          ['Total employees', '—', 'Employee salary records'],
          ['Current payroll', '—', 'Payroll cycle'],
          ['Payslips generated', '—', 'Current period'],
          ['Pending actions', '—', 'Requires attention'],
        ].map(([label, value, hint]) => <article className="salary-stat-card" key={label}><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>)}
      </section>
      <SalaryDashboard employees={(employees ?? []).map(employee => ({ id: employee.id, code: employee.employee_code ?? '', name: employee.display_name ?? '' }))} locations={locations ?? []} companyName={company?.name ?? 'Your Company'} logoUrl={company?.logo_url ?? null} />
    </div>
  </main>;
}
