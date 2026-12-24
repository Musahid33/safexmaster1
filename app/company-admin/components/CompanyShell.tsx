'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, ChevronDown, LockKeyhole, LogOut, Menu, Search, ShieldCheck, X } from 'lucide-react';
import { HeaderLocation } from './HeaderLocation';
import { signOut } from '@/app/admin-auth/actions';
import type { AddonAccess } from '@/lib/server/addons';
import { companyGroups, companyPages, getCompanyPage } from '../config';

export function CompanyShell({ children, companyName, logoUrl, locations = [], selectedLocation = 'all', addonAccess = { notification_engine: false, salary_management: false } }: { children: React.ReactNode; companyName?: string | null; logoUrl?: string | null; locations?: { id: string; name: string }[]; selectedLocation?: string; addonAccess?: AddonAccess }) {
  const path = usePathname();
  function closeMenu() {
    const toggle = document.getElementById('company-menu-toggle') as HTMLInputElement | null;
    if (toggle) toggle.checked = false;
  }
  const [search, setSearch] = useState('');
  if (path === '/company-admin/login') return <div className="owner-root company-admin-root">{children}</div>;
  const preview = path === '/company-console-preview' || path.startsWith('/company-console-preview/');
  const base = preview ? '/company-console-preview' : '/company-admin';
  const current = getCompanyPage(path.split('/')[2] || 'dashboard');
  const filteredSections = new Set(['dashboard', 'employees', 'employee-passport', 'safety-management', 'all-safety-reports', 'near-miss', 'hazard', 'safety-observation', 'grievances-speak-up', 'feedback-suggestions', 'training', 'rewards', 'events']);
  const isCompanyWide = selectedLocation !== 'all' && !filteredSections.has(current?.slug ?? '');
  const filtered = companyPages.filter((page) => !page.hidden && page.title.toLowerCase().includes(search.toLowerCase()));
  return <div className="owner-root owner-shell company-admin-root">
    <input type="checkbox" id="company-menu-toggle" className="owner-menu-toggle" aria-label="Toggle navigation" />
    <label className="owner-backdrop" htmlFor="company-menu-toggle" aria-label="Close navigation" />
    <aside className="owner-sidebar">
      <Link className="owner-brand" href={`${base}/dashboard`} onClick={closeMenu}><img src={logoUrl || "/icon-192.png"} alt="" /><span><strong>{companyName || 'Company Name'}</strong><small>Safety Management System Console</small></span></Link>
      <label className="owner-mobile-close" htmlFor="company-menu-toggle" aria-label="Close navigation"><X size={20} /></label>
      <div className="owner-workspace"><span className="owner-workspace-icon"><ShieldCheck size={18} /></span><span><b>Company workspace</b><small>Data not connected</small></span><ChevronDown size={15} /></div>
      <div className="owner-side-search"><Search size={15} /><input aria-label="Search navigation" placeholder="Find a page..." value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <nav className="owner-nav" aria-label="Company admin navigation">{companyGroups.map((group) => { const items = filtered.filter((item) => item.group === group); return items.length ? <div className="owner-nav-group" key={group}><div className="owner-nav-heading">{group}</div>{items.map(({ slug, title, subtitle, icon: Icon }) => {
        const addon = slug === 'global-expiry-alerts' ? 'notification_engine' : slug === 'salary-management' ? 'salary_management' : null;
        if (addon && !addonAccess[addon]) return <span key={slug} className="company-addon-locked" aria-disabled="true" title="Add-on locked. Contact Super Admin."><Icon size={17} /><span>{title}</span><LockKeyhole size={14} /><small>Locked</small></span>;
        const contents = <><Icon size={17} /><span>{title}{subtitle && <small style={{ display: 'block', fontSize: '0.72rem', fontWeight: 400, opacity: 0.8 }}>{subtitle}</small>}</span>{current?.slug === slug && <i />}</>;
        const linkProps = { href: slug === 'salary-management' ? '/salary-management/login' : `${base}/${slug}`, className: current?.slug === slug ? 'is-active' : '', 'aria-current': current?.slug === slug ? 'page' as const : undefined };
        return preview ? <a key={slug} {...linkProps}>{contents}</a> : <Link key={slug} {...linkProps} onClick={closeMenu} {...(slug === 'salary-management' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{contents}</Link>;
      })}</div> : null; })}{filtered.length === 0 && <p className="owner-no-nav">No pages found.</p>}</nav>
      {!preview && <form action={signOut}><button type="submit" className="company-logout"><LogOut size={17} /> Logout</button></form>}
      <div className="owner-side-footer"><span className="owner-side-avatar">CA</span><span><b>Company admin</b><small>Workspace preview</small></span><ShieldCheck size={16} /></div>
    </aside>
    <div className="owner-main"><header className="owner-header"><div className="owner-header-left"><label className="owner-menu-button" htmlFor="company-menu-toggle" aria-label="Open navigation"><Menu size={20} /></label><span>Company workspace</span><span className="owner-crumb-sep">/</span><b>{current?.title || 'Company Admin'}</b></div><div className="owner-header-actions"><HeaderLocation locations={locations} current={selectedLocation} preview={preview} /><span className="owner-preview-badge"><i /> Preview mode</span><Link href={`${base}/notifications`} className="owner-icon-button" aria-label="Notifications"><Bell size={19} /></Link><span className="owner-header-divider" /><details className="company-account-menu"><summary className="owner-header-profile" aria-label="Open account menu"><span className="owner-side-avatar">CA</span><span><b>Company admin</b><small>{preview ? 'Workspace preview' : 'Account'}</small></span><ChevronDown size={14} /></summary><div className="company-account-dropdown"><Link href={`${base}/profile`}>My Profile</Link>{preview ? <span className="account-disabled">Logout unavailable in preview</span> : <form action={signOut}><button type="submit"><LogOut size={16} /> Logout</button></form>}</div></details></div></header>
      <div className="owner-content"><div className="owner-preview-note"><LockKeyhole size={16} /><span><b>UI preview only.</b> Company data and management actions are not connected yet. Do not enter sensitive information.</span><Link href="/company-admin/login">View login</Link></div>{isCompanyWide && <div className="dash-note" role="status">This page is company-wide and is not filtered by the selected location.</div>}{children}</div><footer className="owner-footer"><span>© SafetyOS · Company console</span><span>Designed for safer workplaces</span></footer>
    </div>
  </div>;
}
