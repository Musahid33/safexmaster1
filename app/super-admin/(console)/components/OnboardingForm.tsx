'use client';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { companySlugFromName, companyPortalUrl } from '@/lib/company-url';
import { onboardCompany } from '../../super-admin-actions';

export function OnboardingForm() {
  const router = useRouter();
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [state, action, pending] = useActionState(onboardCompany, { error: '', success: '' });
  useEffect(() => { if (state.success) router.refresh(); }, [state.success, router]);
  return <form action={action} className="emp-form" style={{ padding: 20 }}>
    <label>Company name<input name="name" placeholder="e.g. Acme Industries" required maxLength={120} autoFocus onChange={event => { if (!slugEdited) setSlug(companySlugFromName(event.target.value)); }} /></label>
    <label>Company short name (optional)<input name="short_name" placeholder="e.g. EIPL" maxLength={40} /><small>Shown when the company logo is unavailable.</small></label>
    <label>Public logo HTTPS URL (optional)<input name="logo_url" type="url" placeholder="https://…" maxLength={2048} /><small>Used on the public company portal. A publicly accessible image is required.</small></label>
    <label>Portal slug (subdomain)<input name="slug" placeholder="e.g. acme-industries" required maxLength={63} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={event => { setSlugEdited(true); setSlug(event.target.value.toLowerCase()); }} /><small>{companyPortalUrl(slug) ?? 'Enter a company name to choose its URL.'}</small></label>
    <label>Company code (optional)<input name="code" placeholder="e.g. A100" maxLength={20} style={{ textTransform: 'uppercase' }} /></label>
    <label>First location name<input name="location_name" placeholder="e.g. Head Office" maxLength={120} required /></label>
    <label>Admin username<input name="admin_username" placeholder="e.g. acmeadmin" required minLength={3} maxLength={64} /></label>
    <label>Admin password<input name="admin_password" type="password" placeholder="Minimum 8 characters" required minLength={8} maxLength={1024} /></label>
    <p style={{fontSize: 12, color: "#5d6870"}}>The URL requires wildcard DNS and HTTPS configuration. Password recovery is not yet connected; share credentials securely.</p>
    {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
    {state.success && <div className="emp-form-ok" role="status">{state.success}</div>}
    <div className="emp-modal-actions" style={{ justifyContent: 'flex-start' }}>
      <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Onboarding…' : 'Onboard Company'}</button>
    </div>
  </form>;
}
