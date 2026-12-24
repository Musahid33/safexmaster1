'use client';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Building2, PlusCircle, X } from 'lucide-react';
import { companyPortalUrl } from '@/lib/company-url';
import { filterCompanies } from '@/lib/company-list-filter';
import type { CompanyRow, CompanyAddonSetting } from '@/lib/server/super-admin-data';
import { setCompanyActive, setCompanyPlan, setCompanyAddon, createSalaryAccount, getCompanyBranding, updateCompanyBranding } from '../../super-admin-actions';

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export function CompaniesTable({ rows }: { rows: CompanyRow[] | null }) {
  const connected = rows !== null;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [plan, setPlan] = useState('all');
  const [branding, setBranding] = useState<CompanyRow | null>(null);
  const filtered = filterCompanies(rows ?? [], query, status, plan);
  const plans = [...new Set((rows ?? []).map(row => row.plan))].sort();
  return <>
    <div className="owner-page-heading"><div>
      <div className="owner-eyebrow">COMPANIES <span> / </span> ALL COMPANIES</div>
      <h1>All Companies</h1>
      <p>Every company on the platform — activate, suspend and manage.</p>
    </div></div>
    <section className="owner-card owner-table-card">
      {connected && rows.length > 0 && <div className="owner-table-tools emp-tools">
        <label className="owner-table-search"><span className="dash-sr-only">Search companies</span><input aria-label="Search companies" placeholder="Search name, slug or code" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <label> Status <select aria-label="Filter company status" value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
        <label> Plan <select aria-label="Filter company plan" value={plan} onChange={e => setPlan(e.target.value)}><option value="all">All plans</option>{plans.map(p => <option key={p} value={p}>{p}</option>)}</select></label>
        <span className="owner-count">{filtered.length} shown</span>
      </div>}
      {!connected || rows.length === 0
        ? <div className="owner-empty"><span><Building2 size={22} /></span><h3>{connected ? 'No companies yet' : 'Not connected'}</h3><p>{connected ? 'Onboard your first company from the Onboard Company page.' : 'Companies will appear when the database is connected.'}</p></div>
        : filtered.length === 0 ? <div className="owner-empty"><h3>No matching companies</h3><p>Try another search or filter.</p></div> : <div className="owner-table-scroll"><table className="emp-table">
            <thead><tr><th>Company</th><th>Company URL</th><th>Plan</th><th>Employees</th><th>Locations</th><th>Reports</th><th>Admins</th><th>Status</th><th><span className="dash-sr-only">Actions</span></th></tr></thead>
            <tbody>{filtered.map((row) => <tr key={row.id}>
              <td><b>{row.name}</b>{row.code && <span className="rpt-sub">Code: {row.code}</span>}</td>
              <td>{companyPortalUrl(row.slug) ? <a href={companyPortalUrl(row.slug)!} target="_blank" rel="noopener noreferrer">{companyPortalUrl(row.slug)}</a> : <span>Invalid URL slug</span>}</td>
              <td><span className="dash-status dash-status-progress">{row.plan}</span></td>
              <td>{row.employees}</td><td>{row.locations}</td><td>{row.reports}</td><td>{row.admins}</td>
              <td><span className={`dash-status ${row.active ? 'dash-status-closed' : 'dash-status-open'}`}>{row.active ? 'Active' : 'Suspended'}</span></td>
              <td><CompanyStatusAction row={row} /><button type="button" className="emp-toggle" onClick={() => setBranding(row)}>Edit branding</button></td>
            </tr>)}</tbody>
          </table></div>}
    </section>
    {branding && <BrandingModal company={branding} onClose={() => setBranding(null)} />}
  </>;
}

function CompanyStatusAction({ row }: { row: CompanyRow }) {
  const [state, action, pending] = useActionState(setCompanyActive, { error: '', success: '' });
  return <form action={action} onSubmit={event => { if (!window.confirm(`${row.active ? "Suspend" : "Activate"} ${row.name}?`)) event.preventDefault(); }}>
    <input type="hidden" name="id" value={row.id} />
    <input type="hidden" name="active" value={String(!row.active)} />
    <button type="submit" className="emp-toggle" disabled={pending}>{pending ? 'Saving…' : row.active ? 'Suspend' : 'Activate'}</button>
    {state.error && <span role="alert">{state.error}</span>}
    {state.success && <span role="status">{state.success}</span>}
  </form>;
}

function BrandingForm({ company, initial, onClose }: { company: CompanyRow; initial: { shortName: string; logoUrl: string }; onClose: () => void }) {
  const [state, action, pending] = useActionState(updateCompanyBranding, { error: '', success: '' });
  return <form action={action} className="emp-form">
    <input type="hidden" name="id" value={company.id} />
    <label>Company short name<input name="short_name" maxLength={40} defaultValue={initial.shortName} /></label>
    <label>Public logo URL<input name="logo_url" type="url" maxLength={2048} defaultValue={initial.logoUrl} placeholder="https://example.com/logo.png" /><small>HTTPS URL only. Leave blank to use the short name.</small></label>
    {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}{state.success && <div className="emp-form-ok" role="status">{state.success}</div>}
    <div className="emp-modal-actions"><button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Close</button><button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Saving…' : 'Save branding'}</button></div>
  </form>;
}

function BrandingModal({ company, onClose }: { company: CompanyRow; onClose: () => void }) {
  const [data, setData] = useState<{ shortName: string; logoUrl: string } | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { let mounted = true; getCompanyBranding(company.id).then(value => { if (mounted) { setData(value); setLoading(false); } }).catch(() => { if (mounted) setLoading(false); }); return () => { mounted = false; }; }, [company.id]);
  return <div className="emp-modal-backdrop" role="presentation" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="emp-modal" role="dialog" aria-modal="true" aria-label={`Edit branding for ${company.name}`}>
      <div className="emp-modal-head"><h2>Branding — {company.name}</h2><button type="button" className="emp-modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
      {loading ? <p className="emp-form">Loading branding…</p> : data ? <BrandingForm company={company} initial={data} onClose={onClose} /> : <p className="emp-form" role="alert">Branding could not be loaded. No changes were made.</p>}
    </div>
  </div>;
}

export function SubscriptionsTable({ rows, addons }: { rows: CompanyRow[] | null; addons: CompanyAddonSetting[] | null }) {
  const [editing, setEditing] = useState<CompanyRow | null>(null);
  const [salaryCompany, setSalaryCompany] = useState<CompanyRow | null>(null);
  const router = useRouter();
  const connected = rows !== null;
  return <>
    <div className="owner-page-heading"><div>
      <div className="owner-eyebrow">COMPANIES <span> / </span> SUBSCRIPTIONS</div>
      <h1>Subscriptions</h1>
      <p>Manage main subscription dates and optional add-ons. Billing is not connected.</p>
    </div></div>
    <section className="owner-card owner-table-card">
      {!connected || rows.length === 0
        ? <div className="owner-empty"><span><Building2 size={22} /></span><h3>{connected ? 'No companies yet' : 'Not connected'}</h3><p>{connected ? 'Subscriptions will appear once companies are onboarded.' : 'Subscriptions will appear when the database is connected.'}</p></div>
        : <div className="owner-table-scroll"><table className="emp-table">
            <thead><tr><th>Company</th><th>Plan</th><th>Main subscription ends</th><th>Status</th><th>Notification &amp; Alert Engine · ₹149</th><th>Salary MNGT · ₹149</th><th><span className="dash-sr-only">Actions</span></th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id}>
              <td><b>{row.name}</b></td>
              <td><span className="dash-status dash-status-progress">{row.plan}</span></td>
              <td className="rpt-date">{(row.subscriptionEndsAt ?? (row.plan === 'trial' ? row.trialEndsAt : null)) ? dateFormat.format(new Date((row.subscriptionEndsAt ?? row.trialEndsAt)!)) : 'Not set — locked'}</td>
              <td><span className={`dash-status ${row.active ? 'dash-status-closed' : 'dash-status-open'}`}>{row.active ? 'Active' : 'Suspended'}</span></td>
              <td><AddonToggle company={row} feature="notification_engine" addons={addons} /></td>
              <td><AddonToggle company={row} feature="salary_management" addons={addons} /><button type="button" className="emp-toggle" onClick={() => setSalaryCompany(row)}>Create salary login</button></td>
              <td><button type="button" className="emp-toggle" onClick={() => setEditing(row)}>Edit plan</button></td>
            </tr>)}</tbody>
          </table></div>}
    </section>
    {editing && <PlanModal company={editing} onClose={() => { setEditing(null); router.refresh(); }} />}
    {salaryCompany && <SalaryAccountModal company={salaryCompany} onClose={() => setSalaryCompany(null)} />}
  </>;
}

function SalaryAccountModal({ company, onClose }: { company: CompanyRow; onClose: () => void }) {
  const [state, action, pending] = useActionState(createSalaryAccount, { error: '', success: '' });
  return <div className="emp-modal-backdrop" role="presentation" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="emp-modal" role="dialog" aria-modal="true" aria-label={`Create salary login for ${company.name}`}>
      <div className="emp-modal-head"><h2>Create salary login — {company.name}</h2><button type="button" className="emp-modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
      <form action={action} className="emp-form"><input type="hidden" name="id" value={company.id} />
        <p>Creates a separate login for Salary MNGT, not a Company Admin login. Super Admin must share credentials securely. Recovery is not connected.</p>
        <label>Salary username<input name="salary_username" minLength={3} maxLength={64} required autoComplete="off" /></label>
        <label>Salary password<input name="salary_password" type="password" minLength={8} maxLength={1024} required autoComplete="new-password" /></label>
        {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}{state.success && <div className="emp-form-ok" role="status">{state.success}</div>}
        <div className="emp-modal-actions"><button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Close</button><button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Creating…' : 'Create login'}</button></div>
      </form>
    </div>
  </div>;
}

function AddonToggle({ company, feature, addons }: { company: CompanyRow; feature: CompanyAddonSetting['feature']; addons: CompanyAddonSetting[] | null }) {
  const [state, action, pending] = useActionState(setCompanyAddon, { error: '', success: '' });
  const router = useRouter();
  useEffect(() => { if (state.success) router.refresh(); }, [state.success, router]);
  if (!addons) return <span>Not connected</span>;
  const enabled = addons.some(a => a.company_id === company.id && a.feature === feature && a.enabled);
  const expires = company.subscriptionEndsAt ?? (company.plan === 'trial' ? company.trialEndsAt : null);
  const active = enabled && company.active && !!expires && Date.parse(expires) > Date.now();
  return <form action={action}>
    <input type="hidden" name="id" value={company.id} /><input type="hidden" name="feature" value={feature} /><input type="hidden" name="enabled" value={String(!enabled)} />
    <button className="emp-toggle" disabled={pending} type="submit">{pending ? 'Saving…' : enabled ? 'Turn OFF' : 'Turn ON'}</button>
    <small style={{ display: 'block' }}>{enabled ? (active ? 'Enabled' : 'ON, access locked: check subscription') : 'OFF · locked'}</small>
    {state.error && <span role="alert">{state.error}</span>}{state.success && <span role="status">{state.success}</span>}
  </form>;
}

function PlanModal({ company, onClose }: { company: CompanyRow; onClose: () => void }) {
  const [state, action, pending] = useActionState(setCompanyPlan, { error: '', success: '' });
  return <div className="emp-modal-backdrop" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="emp-modal" role="dialog" aria-modal="true" aria-label={`Edit plan for ${company.name}`}>
      <div className="emp-modal-head"><h2>Edit plan — {company.name}</h2><button type="button" className="emp-modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
      <form action={async (form) => { await action(form); }} className="emp-form">
        <input type="hidden" name="id" value={company.id} />
        <label>Plan
          <select name="plan" defaultValue={company.plan}>
            <option value="trial">Trial</option><option value="starter">Starter</option><option value="pro">Pro</option><option value="enterprise">Enterprise</option>
          </select>
        </label>
        <label>Main subscription end date (India time)<input name="subscription_end_date" type="date" defaultValue={(company.subscriptionEndsAt ?? (company.plan === 'trial' ? company.trialEndsAt : null)) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date((company.subscriptionEndsAt ?? company.trialEndsAt)!)) : ''} /><small>Add-ons use this date. Missing or expired dates keep access locked. Trial uses the trial end if this is blank.</small></label>
        {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
        {state.success && <div className="emp-form-ok" role="status">{state.success}</div>}
        <div className="emp-modal-actions">
          <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Close</button>
          <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Saving…' : 'Save plan'}</button>
        </div>
      </form>
    </div>
  </div>;
}

export function OnboardPlaceholder() {
  return <div className="owner-empty"><span><PlusCircle size={22} /></span><h3>Onboarding form below</h3></div>;
}
