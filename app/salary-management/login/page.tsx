import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { addonEnabled } from '@/lib/server/addons';
import { salaryAccess } from '@/lib/server/salary-auth';
import { SalaryLoginForm } from './SalaryLoginForm';
import '../salary.css';

export const dynamic = 'force-dynamic';
export default async function SalaryLogin() {
  const context = await requireAdminAccess();
  const enabled = await addonEnabled(context.activeCompanyId, 'salary_management');
  if (enabled && await salaryAccess(context.activeCompanyId, context.userId)) redirect('/salary-management');
  return <main className="salary-shell"><section className="salary-card"><span className="salary-eyebrow">SAFEX · RESTRICTED WORKSPACE</span><h1>Salary MNGT</h1>
    {enabled ? <><p>Sign in with your separate salary username and password.</p><SalaryLoginForm /><p className="salary-hint">Your Company Admin password does not grant salary access. Ask Super Admin for salary credentials.</p></> : <p role="status">Salary MNGT is locked or the subscription has expired. Contact Super Admin.</p>}
    <Link href="/company-admin/dashboard">Back to Company Admin</Link></section></main>;
}
