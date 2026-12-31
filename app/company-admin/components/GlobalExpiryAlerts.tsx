'use client';
import { useActionState, useEffect, useMemo, useState, useTransition } from 'react';
import { BellRing, Plus, Search, X } from 'lucide-react';
import { expiryDays, expiryStatus, type ExpiryRecord, type ExpiryStatus } from '@/lib/expiry-tracker';
import { saveExpiryRecord, deleteExpiryRecord, type ExpiryActionState } from '../expiry-actions';
import './global-expiry-alerts.css';

type Location = { id: string; name: string };
const empty = { error: '', success: '' };
const statuses: ExpiryStatus[] = ['Valid', 'Due soon', 'Critical', 'Expired'];

function RecordForm({ record, locations, onClose }: { record: ExpiryRecord | null; locations: Location[]; onClose: () => void }) {
  const [state, action, pending] = useActionState(saveExpiryRecord, empty);
  useEffect(() => { if (state.success) onClose(); }, [state.success, onClose]);
  return <div className="expiry-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="expiry-modal" role="dialog" aria-modal="true" aria-labelledby="expiry-form-title">
      <div className="expiry-modal-head"><div><h2 id="expiry-form-title">{record ? 'Edit expiry record' : 'Add expiry record'}</h2><p>Track documents, vehicles and equipment.</p></div><button type="button" onClick={onClose} aria-label="Close"><X size={20} /></button></div>
      <form action={action} className="expiry-form">
        {record && <input type="hidden" name="id" value={record.id} />}
        <label>Document name <span>*</span><input name="name" maxLength={160} defaultValue={record?.name} required placeholder="e.g. Insurance or inspection certificate" /></label>
        <label>Category <span>*</span><input name="category" maxLength={80} defaultValue={record?.category} required list="expiry-category-options" placeholder="e.g. Vehicle, TPI, Calibration" /><datalist id="expiry-category-options"><option value="Vehicle" /><option value="TPI" /><option value="Calibration" /><option value="Welding" /><option value="Chain Block" /></datalist></label>
        <label>Holder / vehicle / equipment<input name="holder" maxLength={160} defaultValue={record?.holder} placeholder="Name or registration number" /></label>
        <label>Location<select name="location_id" defaultValue={record?.location_id ?? ''}><option value="">Company-wide</option>{locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label>Issue date<input name="issue_date" type="date" defaultValue={record?.issue_date ?? ''} /></label>
        <label>Expiry date <span>*</span><input name="expiry_date" type="date" defaultValue={record?.expiry_date} required /></label>
        <label>Alert days before expiry<input name="alert_days" defaultValue={record?.alert_days.join(', ') ?? '30, 15, 7'} required placeholder="30, 15, 7" /><small>Comma-separated days, up to 10 values.</small></label>
        <label>Alert recipients<input name="recipients" defaultValue={record?.recipients} maxLength={500} placeholder="Email or phone details" /></label>
        <fieldset><legend>Alert preferences</legend><label><input type="checkbox" name="alert_enabled" defaultChecked={record?.alert_enabled ?? false} /> Enable alerts</label><label><input type="checkbox" name="email_enabled" defaultChecked={record?.email_enabled ?? false} /> Email</label><label><input type="checkbox" name="whatsapp_enabled" defaultChecked={record?.whatsapp_enabled ?? false} /> WhatsApp</label></fieldset>
        <p className="expiry-note">Preferences are saved only. Email and WhatsApp delivery is not connected.</p>
        {state.error && <p className="expiry-error" role="alert">{state.error}</p>}
        <div className="expiry-form-actions"><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="expiry-primary" disabled={pending}>{pending ? 'Saving…' : 'Save record'}</button></div>
      </form>
    </section>
  </div>;
}

function DeleteRecord({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(deleteExpiryRecord, empty);
  return <form action={action} onSubmit={e => { if (!window.confirm(`Delete “${name}”? This cannot be undone.`)) e.preventDefault(); }}><input type="hidden" name="id" value={id} /><button className="expiry-delete" disabled={pending} type="submit">Delete</button>{state.error && <span role="alert">{state.error}</span>}</form>;
}

export function GlobalExpiryAlerts({ rows, locations, preview = false }: { rows: ExpiryRecord[] | null; locations: Location[]; preview?: boolean }) {
  const [category, setCategory] = useState('All');
  const [status, setStatus] = useState('All');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<ExpiryRecord | null | undefined>(undefined);
  const [importMessage, setImportMessage] = useState('');
  const [importing, startImport] = useTransition();
  const records = useMemo(() => (rows ?? []).map(row => ({ ...row, days: expiryDays(row.expiry_date), status: expiryStatus(expiryDays(row.expiry_date)) })), [rows]);
  const categories = [...new Set(records.map(r => r.category))].sort((a,b) => a.localeCompare(b));
  const filtered = records.filter(r => (category === 'All' || r.category === category) && (status === 'All' || r.status === status) && [r.name, r.category, r.holder].some(v => v.toLowerCase().includes(query.toLowerCase())));
  const totals = [{ name: 'Total records', value: records.length }, ...statuses.map(s => ({ name: s, value: records.filter(r => r.status === s).length }))];
  function downloadTemplate() {
    const csv = 'name,category,holder,location,issue_date,expiry_date,alert_days,recipients,alert_enabled,email_enabled,whatsapp_enabled\nInsurance Certificate,Vehicle,TRUCK-01,All locations,2027-01-01,2027-12-31,"30,15,7",safety@example.com,true,false,false\n';
    const link = document.createElement('a');
    link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
    link.download = 'notification-alert-records-template.csv';
    link.click();
  }
  function parseCsvLine(line: string): string[] {
    const cells: string[] = []; let cell = ''; let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];
      if (char === '"') { if (quoted && line[i + 1] === '"') { cell += '"'; i += 1; } else quoted = !quoted; }
      else if (char === ',' && !quoted) { cells.push(cell.trim()); cell = ''; }
      else cell += char;
    }
    cells.push(cell.trim());
    return cells;
  }
  async function importCsv(file: File | undefined) {
    if (!file) return;
    const lines = (await file.text()).split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) { setImportMessage('CSV has no data rows.'); return; }
    const headers = parseCsvLine(lines[0]).map(value => value.toLowerCase());
    const index = (name: string) => headers.indexOf(name);
    const locationByName = new Map(locations.map(location => [location.name.toLowerCase(), location.id]));
    const outcome: string[] = [];
    startImport(async () => {
      for (const line of lines.slice(1).slice(0, 200)) {
        const cells = parseCsvLine(line);
        const form = new FormData();
        const value = (name: string) => index(name) >= 0 ? cells[index(name)] ?? '' : '';
        const location = value('location');
        for (const [key, field] of [['name','name'],['category','category'],['holder','holder'],['issue_date','issue_date'],['expiry_date','expiry_date'],['alert_days','alert_days'],['recipients','recipients']] as const) form.set(field, value(key));
        form.set('location_id', location && location.toLowerCase() !== 'all locations' ? locationByName.get(location.toLowerCase()) ?? location : '');
        if (value('alert_enabled').toLowerCase() === 'true') form.set('alert_enabled', 'on');
        if (value('email_enabled').toLowerCase() === 'true') form.set('email_enabled', 'on');
        if (value('whatsapp_enabled').toLowerCase() === 'true') form.set('whatsapp_enabled', 'on');
        const result: ExpiryActionState = await saveExpiryRecord({ error: '', success: '' }, form);
        if (result.error) outcome.push(result.error);
      }
      setImportMessage(outcome.length ? `${outcome.length} row(s) failed. Check dates, location names and required fields.` : 'Excel data uploaded successfully.');
    });
  }
  return <div className="expiry-page">
     <div className="owner-page-heading"><div><div className="owner-eyebrow">ADD-ON FEATURES <span> / </span> NOTIFICATION &amp; ALERT SYSTEM</div><h1>Notification &amp; Alert System</h1><p>Track expiry dates across documents, vehicles and equipment.</p></div><button type="button" className="expiry-primary" disabled={rows === null || preview} onClick={() => setEditing(null)}><Plus size={17} /> Add record</button></div>
    <div className="expiry-notice"><BellRing size={19} /><div><strong>Alert delivery not connected</strong><p>Expiry status is calculated automatically. Alert preferences can be saved, but no email or WhatsApp messages are sent yet.</p></div></div>
    {preview && <p className="expiry-note">Design preview only. No company records are loaded or saved.</p>}
    {!preview && rows === null && <p className="expiry-error" role="status">Expiry records are unavailable. Check database configuration and apply the expiry tracker migration.</p>}
     <div className="expiry-import-tools"><button type="button" onClick={downloadTemplate}>Download Excel template</button><label className="expiry-upload-button">Upload filled Excel/CSV<input type="file" accept=".csv,text/csv" disabled={preview || importing} onChange={event => void importCsv(event.target.files?.[0])} /></label>{importing && <span>Uploading…</span>}{importMessage && <span role="status">{importMessage}</span>}</div>
     <div className="expiry-categories"><button className={category === 'All' ? 'selected' : ''} onClick={() => setCategory('All')}>All <span>{records.length}</span></button>{categories.map(c => <button key={c} className={category === c ? 'selected' : ''} onClick={() => setCategory(c)}>{c} <span>{records.filter(r => r.category === c).length}</span></button>)}</div>
    <div className="expiry-stats">{totals.map(t => <div className={`expiry-stat ${t.name.toLowerCase().replace(' ', '-')}`} key={t.name}><strong>{rows === null ? '—' : t.value}</strong><span>{t.name}</span></div>)}</div>
    <section className="expiry-sheet"><div className="expiry-toolbar"><label><Search size={16} /><input aria-label="Search expiry records" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search document, holder..." /></label><select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}><option value="All">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}</select><span>{filtered.length} records</span></div>
      <div className="expiry-scroll"><table><thead><tr><th>Document name</th><th>Category</th><th>Holder / vehicle</th><th>Location</th><th>Issue date</th><th>Expiry date</th><th>Status</th><th>Days left</th><th>Alert days</th><th>Recipients</th><th>Channels</th><th>Actions</th></tr></thead><tbody>{filtered.map(row => <tr key={row.id}><td><strong>{row.name}</strong></td><td>{row.category}</td><td>{row.holder || '—'}</td><td>{locations.find(l => l.id === row.location_id)?.name ?? (row.location_id ? 'Unavailable location' : 'Company-wide')}</td><td>{row.issue_date || '—'}</td><td>{row.expiry_date}</td><td><span className={`expiry-badge ${row.status.toLowerCase().replace(' ', '-')}`}>{row.status}</span><small>Alerts {row.alert_enabled ? 'on' : 'off'}</small></td><td>{row.days < 0 ? `${Math.abs(row.days)} overdue` : row.days}</td><td>{row.alert_days.map(d => `${d}d`).join(', ')}</td><td>{row.recipients || '—'}</td><td>{[row.email_enabled && 'Email', row.whatsapp_enabled && 'WhatsApp'].filter(Boolean).join(', ') || '—'}</td><td><div className="expiry-row-actions"><button type="button" onClick={() => setEditing(row)}>Edit</button><DeleteRecord id={row.id} name={row.name} /></div></td></tr>)}{filtered.length === 0 && <tr><td colSpan={12} className="expiry-empty">{rows === null ? 'Records are not connected.' : records.length ? 'No matching records.' : 'No expiry records yet. Add a record to start tracking.'}</td></tr>}</tbody></table></div>
    </section><p className="expiry-legend"><b>Valid</b> &gt; 30 days · <b>Due soon</b> 8–30 days · <b>Critical</b> 0–7 days · <b>Expired</b> past due. Dates use India time.</p>
    {editing !== undefined && <RecordForm record={editing} locations={locations} onClose={() => setEditing(undefined)} />}
  </div>;
}
