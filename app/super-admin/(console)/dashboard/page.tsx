import Link from 'next/link';
import { ArrowRight, Building2, ChartNoAxesCombined, FileWarning, Plus, ShieldCheck, Users } from 'lucide-react';
import { loadCompanies, loadPlatformStats } from '@/lib/server/super-admin-data';
import { requireSuperAdminAccess } from '@/lib/server/super-admin-guard';

export const dynamic = 'force-dynamic';
const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export default async function SuperAdminDashboard() {
  const [stats, companies, admin] = await Promise.all([loadPlatformStats(), loadCompanies(), requireSuperAdminAccess()]);
  return <SuperAdminDashboardView stats={stats} companies={companies} adminName={admin.name} />;
}

export function SuperAdminDashboardView({ stats, companies, adminName }: { stats: import('@/lib/server/super-admin-data').PlatformStats | null; companies: import('@/lib/server/super-admin-data').CompanyRow[] | null; adminName: string }) {
  const plans = ['trial', 'starter', 'pro', 'enterprise'].map(plan => ({ name: plan, count: companies?.filter(c => c.plan === plan).length ?? 0 }));
  const cards = [
    { label: 'Total companies', value: stats?.companies, sub: 'Company workspaces', icon: Building2 },
    { label: 'Active companies', value: stats?.activeCompanies, sub: 'Enabled company records', icon: ShieldCheck },
    { label: 'Company users', value: stats?.totalEmployees, sub: 'Across all companies', icon: Users },
    { label: 'Safety reports', value: stats?.totalReports, sub: 'Platform-wide', icon: FileWarning },
  ];
  return <div className="sa-dashboard">
    <div className="sa-dashboard-head"><div><div className="sa-breadcrumb">OVERVIEW <span>/</span> DASHBOARD</div><h1>Welcome, {adminName}</h1><p>Your platform, all in one place.</p></div><Link className="sa-primary-link" href="/super-admin/onboarding"><Plus size={17} /> Create company</Link></div>
    {!stats && <div className="sa-data-alert" role="status">Platform statistics are temporarily unavailable. Please check your database connection.</div>}
    <div className="sa-metric-grid">{cards.map(({label, value, sub, icon: Icon}, i) => <div className="sa-metric" key={label}><div className={`sa-metric-icon sa-tone-${i}`}><Icon size={19} /></div><span>{label}</span><strong>{value?.toLocaleString('en-IN') ?? '—'}</strong><small>{sub}</small></div>)}</div>
    <div className="sa-dashboard-grid">
      <section className="sa-panel"><div className="sa-panel-heading"><div><h2>Subscription distribution</h2><p>Companies by assigned plan</p></div><ChartNoAxesCombined size={19} /></div>
        {companies === null ? <p className="sa-panel-empty">Company data is unavailable.</p> : companies.length === 0 ? <p className="sa-panel-empty">Plans will appear when companies are onboarded.</p> : <div className="sa-plan-list">{plans.map(plan => <div key={plan.name} className="sa-plan-row"><span>{plan.name}</span><div className="sa-plan-track"><i style={{width: `${100 * plan.count / companies.length}%`}} /></div><strong>{plan.count}</strong></div>)}</div>}
        <p className="sa-dashboard-note">Assigned plans only. Billing and payment data are not connected.</p>
      </section>
      <section className="sa-panel"><div className="sa-panel-heading"><div><h2>Quick actions</h2><p>Manage your platform</p></div></div>
        <div className="sa-quick-list"><Link href="/super-admin/onboarding"><span><b>Create company</b><small>Onboard a new workspace</small></span><ArrowRight size={17} /></Link><Link href="/super-admin/companies"><span><b>View companies</b><small>Explore company records</small></span><ArrowRight size={17} /></Link><Link href="/super-admin/subscriptions"><span><b>Manage plans</b><small>Review assigned subscriptions</small></span><ArrowRight size={17} /></Link></div>
      </section>
    </div>
    <section className="sa-panel sa-recent"><div className="sa-panel-heading"><div><h2>Recent companies</h2><p>Latest company workspaces</p></div><Link href="/super-admin/companies">View all <ArrowRight size={14} /></Link></div>
      {companies === null ? <p className="sa-panel-empty">Company data is unavailable.</p> : companies.length === 0 ? <p className="sa-panel-empty">No companies yet. Create one to get started.</p> : <div className="owner-table-scroll"><table className="sa-table"><thead><tr><th>Company</th><th>Portal slug</th><th>Plan</th><th>Company users</th><th>Status flag</th><th>Joined</th></tr></thead><tbody>{companies.slice(0, 8).map(row => <tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.slug}</td><td className="sa-capitalize">{row.plan}</td><td>{row.employees}</td><td><span className={row.active ? 'sa-status-on' : 'sa-status-off'}>{row.active ? 'Enabled' : 'Disabled'}</span></td><td>{Number.isNaN(Date.parse(row.createdAt)) ? '—' : dateFormat.format(new Date(row.createdAt))}</td></tr>)}</tbody></table></div>}
    </section>
  </div>;
}
