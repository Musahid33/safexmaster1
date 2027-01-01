'use client';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { companySlugFromName, companyPortalUrl } from '@/lib/company-url';
import { onboardCompany } from '../../super-admin-actions';

export function OnboardingForm() {
  const router = useRouter();
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [employees, setEmployees] = useState<{ name: string; employee_code: string; department: string; passport_pin: string }[]>([]);
  const [employeeFile, setEmployeeFile] = useState('');
  const [state, action, pending] = useActionState(onboardCompany, { error: '', success: '' });
  function parseCsv(line: string) { return line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(value => value.replace(/^"|"$/g, '').trim()); }
  async function importEmployees(file?: File) {
    if (!file) return;
    setEmployeeFile(file.name);
    const lines = (await file.text()).split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) { setEmployees([]); return; }
    const headers = parseCsv(lines[0]).map(value => value.toLowerCase());
    const get = (values: string[], key: string) => { const index = headers.indexOf(key); return index >= 0 ? values[index] ?? '' : ''; };
    setEmployees(lines.slice(1, 501).map(line => { const values = parseCsv(line); return { name: get(values, 'name'), employee_code: get(values, 'employee_code') || get(values, 'employee id'), department: get(values, 'department'), passport_pin: get(values, 'passport_pin') || get(values, 'pin') }; }).filter(row => row.name || row.employee_code));
  }
  function downloadEmployeeTemplate() {
    const csv = 'name,employee_code,department,passport_pin\nRamesh Kumar,EMP-1001,Operations,1234\n';
    const link = document.createElement('a'); link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`; link.download = 'employee-master-template.csv'; link.click();
  }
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
    <div className="onboarding-employee-import">
      <div><strong>Employee Master List (optional)</strong><small>Upload up to 500 employees during onboarding. Employee ID is required; department and PIN are optional.</small></div>
      <div className="onboarding-import-actions"><button type="button" className="owner-button owner-button-secondary" onClick={downloadEmployeeTemplate}>Download template</button><label className="owner-button owner-button-secondary onboarding-file-label">Upload employee CSV<input type="file" accept=".csv,text/csv" onChange={event => void importEmployees(event.target.files?.[0])} /></label></div>
      {employeeFile && <small>{employeeFile} · {employees.length} row(s) ready</small>}
      {employees.length > 0 && <div className="onboarding-employee-preview"><b>Preview</b>{employees.slice(0, 5).map((employee, index) => <span key={`${employee.employee_code}-${index}`}>{employee.employee_code} — {employee.name}</span>)}{employees.length > 5 && <span>+ {employees.length - 5} more</span>}</div>}
      <input type="hidden" name="employees_json" value={JSON.stringify(employees)} />
    </div>
    <p style={{fontSize: 12, color: "#5d6870"}}>The URL requires wildcard DNS and HTTPS configuration. Password recovery is not yet connected; share credentials securely.</p>
    {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
    {state.success && <div className="emp-form-ok" role="status">{state.success}</div>}
    <div className="emp-modal-actions" style={{ justifyContent: 'flex-start' }}>
      <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Onboarding…' : 'Onboard Company'}</button>
    </div>
  </form>;
}
