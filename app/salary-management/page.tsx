import { redirect } from 'next/navigation';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { salaryAccess } from '@/lib/server/salary-auth';
import { salarySignOut } from './actions';
import './salary.css';

export const dynamic = 'force-dynamic';
export default async function SalaryManagement() {
  const context = await requireAdminAccess();
  if (!await salaryAccess(context.activeCompanyId, context.userId)) redirect('/salary-management/login');
  return <main className="salary-shell"><section className="salary-card"><span className="salary-eyebrow">SAFEX · RESTRICTED WORKSPACE</span><h1>Salary MNGT</h1><p>Separate salary login verified.</p><div className="salary-notice"><strong>Salary tools coming soon</strong><p>Payroll management, salary records and employee salary slips are not connected yet. No salary data is shown here.</p></div><form action={salarySignOut}><button type="submit">Sign out of Salary MNGT</button></form></section></main>;
}
