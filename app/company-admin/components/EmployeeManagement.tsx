'use client';
import { useActionState, useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ArchiveRestore, ArrowLeftRight, FileUp, IdCard, Plus, Search, UsersRound, X, Trash2 } from 'lucide-react';
import { parseEmployeeUpdateCsv } from '@/lib/employee-bulk-update';
import type { EmployeeDirectory, EmployeeRow } from '@/lib/server/employees';
import type { EmployeePassport } from '@/lib/server/employees';
import { addEmployee, bulkAddEmployees, bulkUpdateEmployeeNames, deleteEmployee, getEmployeePassport, setEmployeeActive, setEmployeeArchived, transferEmployee, updateEmployeeDetails, updatePassportDetails, type BulkRow } from '../employee-actions';

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '–';
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) { if (event.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="emp-modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={`emp-modal${wide ? ' emp-modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="emp-modal-head">
        <h2>{title}</h2>
        <button type="button" className="emp-modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button>
      </div>
      {children}
    </div>
  </div>;
}

function AddEmployeeDialog({ directory, onClose }: { directory: EmployeeDirectory; onClose: () => void }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(addEmployee, { error: '', success: '' });
  useEffect(() => { if (state.success) { router.refresh(); onClose(); } }, [state.success, router, onClose]);
  return <Modal title="Add Employee" onClose={onClose}>
    <form action={action} className="emp-form">
      <label>Full name<input name="name" placeholder="e.g. Ramesh Kumar" required maxLength={120} autoFocus /></label>
      <label>Employee code<input name="code" placeholder="e.g. EMP-1001" required maxLength={32} style={{ textTransform: 'uppercase' }} /></label>
      <label>Location
        <select name="location_id" defaultValue="">
          <option value="">— Not assigned —</option>
          {directory.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      </label>
      <label>Department
        <select name="department_id" defaultValue="">
          <option value="">— Not assigned —</option>
          {directory.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select>
      </label>
      <label>Photo URL (HTTPS)<input name="photo_url" type="url" placeholder="https://..." /></label>
      <label>Employee Profile PIN (4 digits)<input name="passport_pin" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} required placeholder="••••" /></label>
      <p className="emp-hint">This PIN unlocks private records in the employee profile.</p>
      {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
      <div className="emp-modal-actions">
        <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Adding…' : 'Add Employee'}</button>
      </div>
    </form>
  </Modal>;
}

function EditEmployeeDialog({ employee, directory, onClose }: { employee: EmployeeRow; directory: EmployeeDirectory; onClose: () => void }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(updateEmployeeDetails, { error: '', success: '' });
  useEffect(() => { if (state.success) { router.refresh(); onClose(); } }, [state.success, router, onClose]);
  return <Modal title="Edit Employee" onClose={onClose}>
    <form action={action} className="emp-form">
      <input type="hidden" name="id" value={employee.id} />
      <label>Full name<input name="name" required maxLength={120} defaultValue={employee.name} autoFocus /></label>
      <label>Employee code<input name="code" required maxLength={32} defaultValue={employee.code} style={{ textTransform: 'uppercase' }} /></label>
      <label>Location<select name="location_id" defaultValue={employee.locationId ?? ''}><option value="">— Not assigned —</option>{directory.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
      <label>Department<select name="department_id" defaultValue={employee.departmentId ?? ''}><option value="">— Not assigned —</option>{directory.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label>
      <label>Photo URL (HTTPS)<input name="photo_url" type="url" defaultValue={employee.photoUrl ?? ''} placeholder="https://..." /></label>
      <label>Employee Profile PIN (4 digits)<input name="passport_pin" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} required placeholder="Enter new 4-digit PIN" /></label>
      <p className="emp-hint">Changing the employee code changes the passport lookup. Previously issued QR codes using the old code may no longer work.</p>
      {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
      <div className="emp-modal-actions">
        <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  </Modal>;
}

function BulkUpdateDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [rows, setRows] = useState<{ code: string; name: string }[]>([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof bulkUpdateEmployeeNames>> | null>(null);
  const [pending, startTransition] = useTransition();
  async function readFile(file: File | undefined) {
    setRows([]); setError(''); setResult(null);
    if (!file) return;
    if (file.size > 100_000) { setError('File must be 100 KB or smaller.'); return; }
    try {
      const parsed = parseEmployeeUpdateCsv(await file.text());
      if (!parsed.length || parsed.length > 200) throw new Error('File must contain 1–200 employee rows.');
      setRows(parsed);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not read CSV file.'); }
  }
  function submit() { startTransition(async () => { const outcome = await bulkUpdateEmployeeNames(rows); setResult(outcome); router.refresh(); }); }
  return <Modal title="Bulk update employee names" onClose={onClose} wide>
    <div className="emp-form">
      <p>Use employee code to identify each employee. Only the name is updated; codes, locations and other details are unchanged. Save the Excel template as CSV UTF-8 before upload.</p>
      <a download="employee-name-update-template.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent('employee_code,name\r\n')}>Download CSV template</a>
      <label>Upload CSV<input type="file" accept=".csv,text/csv" disabled={pending} onChange={event => void readFile(event.target.files?.[0])} /></label>
      {error && <div className="emp-form-error" role="alert">{error}</div>}
      {rows.length > 0 && !result && <><p>Review {rows.length} rows before updating. Invalid or duplicate codes will be skipped.</p><div className="owner-table-scroll emp-bulk-preview"><table><thead><tr><th>Employee code</th><th>New name</th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td>{r.code}</td><td>{r.name}</td></tr>)}</tbody></table></div><button type="button" className="owner-button owner-button-primary" disabled={pending} onClick={submit}>{pending ? 'Updating…' : 'Confirm update'}</button></>}
      {result && <div role="status"><p>{result.updated} updated; {result.failures.length} skipped.</p>{result.error && <p>{result.error}</p>}{result.failures.map((f, i) => <p key={i}>Row {f.line} ({f.code}): {f.reason}</p>)}</div>}
    </div>
  </Modal>;
}

function parseCsv(text: string): BulkRow[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).flatMap((line, index) => {
    const cells = line.split(/[,\t]/).map((cell) => cell.trim().replace(/^"|"$/g, ''));
    if (index === 0 && cells[0]?.toLowerCase() === 'name') return [];
    if (!cells[0] && !cells[1]) return [];
    return [{ name: cells[0] ?? '', code: cells[1] ?? '', location: cells[2] ?? '', department: cells[3] ?? '' }];
  });
}

function BulkImportDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<BulkRow[] | null>(null);
  const [result, setResult] = useState<{ added: number; failures: { line: number; code: string; reason: string }[] } | null>(null);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  function importRows() {
    if (!rows) return;
    setError('');
    startTransition(async () => {
      const outcome = await bulkAddEmployees(rows);
      if (outcome.error) { setError(outcome.error); return; }
      setResult({ added: outcome.added, failures: outcome.failures });
      if (outcome.added > 0) router.refresh();
    });
  }

  return <Modal title="Bulk Import Employees" onClose={onClose} wide>
    <div className="emp-form">
      {!rows && !result && <>
        <p className="emp-hint">One employee per line: <code>Name, Code, Location, Department</code> — location and department are optional. You can also paste from Excel.</p>
        <textarea className="emp-bulk-input" rows={8} placeholder={'Ramesh Kumar, EMP-1001, Plant A, Production\nSita Devi, EMP-1002, Plant A, Quality'} value={text} onChange={(event) => setText(event.target.value)} />
        <div className="emp-modal-actions">
          <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="owner-button owner-button-primary" onClick={() => setRows(parseCsv(text))} disabled={!text.trim()}>Review rows</button>
        </div>
      </>}
      {rows && !result && <>
        <p className="emp-hint">{rows.length} row{rows.length === 1 ? '' : 's'} ready to import.</p>
        <div className="owner-table-scroll emp-bulk-preview">
          <table><thead><tr><th>#</th><th>Name</th><th>Code</th><th>Location</th><th>Department</th></tr></thead>
            <tbody>{rows.slice(0, 50).map((row, index) => <tr key={index}><td>{index + 1}</td><td>{row.name || '—'}</td><td>{row.code || '—'}</td><td>{row.location || '—'}</td><td>{row.department || '—'}</td></tr>)}</tbody>
          </table>
          {rows.length > 50 && <p className="emp-hint">…and {rows.length - 50} more.</p>}
        </div>
        {error && <div className="emp-form-error" role="alert">{error}</div>}
        <div className="emp-modal-actions">
          <button type="button" className="owner-button owner-button-secondary" onClick={() => setRows(null)}>Back</button>
          <button type="button" className="owner-button owner-button-primary" onClick={importRows} disabled={pending}>{pending ? 'Importing…' : `Import ${rows.length} employees`}</button>
        </div>
      </>}
      {result && <>
        <p className="emp-hint"><b>{result.added}</b> employee{result.added === 1 ? '' : 's'} added{result.failures.length > 0 ? `, ${result.failures.length} failed` : ''}.</p>
        {result.failures.length > 0 && <div className="owner-table-scroll emp-bulk-preview">
          <table><thead><tr><th>Line</th><th>Code</th><th>Reason</th></tr></thead>
            <tbody>{result.failures.map((failure) => <tr key={failure.line}><td>{failure.line}</td><td>{failure.code}</td><td>{failure.reason}</td></tr>)}</tbody>
          </table>
        </div>}
        <div className="emp-modal-actions">
          <button type="button" className="owner-button owner-button-primary" onClick={onClose}>Done</button>
        </div>
      </>}
    </div>
  </Modal>;
}

function TransferDialog({ directory, employee, onClose }: { directory: EmployeeDirectory; employee: EmployeeRow; onClose: () => void }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(transferEmployee, { error: '', success: '' });
  useEffect(() => { if (state.success) { router.refresh(); onClose(); } }, [state.success, router, onClose]);
  return <Modal title={`Transfer — ${employee.name}`} onClose={onClose}>
    <form action={action} className="emp-form">
      <input type="hidden" name="id" value={employee.id} />
      <label>Location
        <select name="location_id" defaultValue={employee.locationId ?? ''}>
          <option value="">— Not assigned —</option>
          {directory.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      </label>
      <label>Department
        <select name="department_id" defaultValue={employee.departmentId ?? ''}>
          <option value="">— Not assigned —</option>
          {directory.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select>
      </label>
      {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
      <div className="emp-modal-actions">
        <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Transferring…' : 'Transfer Employee'}</button>
      </div>
    </form>
  </Modal>;
}

function PassportDetailsForm({ passport, onSaved }: { passport: EmployeePassport; onSaved: () => void }) {
  const [state, action, pending] = useActionState(updatePassportDetails, { error: '', success: '' });
  useEffect(() => { if (state.success) onSaved(); }, [state.success, onSaved]);
  return <form action={action} className="emp-form">
    <input type="hidden" name="id" value={passport.employee.id} />
    <label>Designation<input name="designation" maxLength={120} defaultValue={passport.details.designation ?? ''} /></label>
    <label>Skill grade<input name="skill_grade" maxLength={80} defaultValue={passport.details.skillGrade ?? ''} /></label>
    <label>Safety pass validity<input name="valid_until" type="date" defaultValue={passport.details.validUntil ?? ''} /></label>
    <label>Photo URL (HTTPS)<input name="photo_url" type="url" maxLength={2000} defaultValue={passport.details.photoUrl ?? ''} placeholder="https://..." /></label>
    {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
    <button className="owner-button owner-button-primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save passport details'}</button>
  </form>;
}

function PassportDialog({ employee, onClose }: { employee: EmployeeRow; onClose: () => void }) {
  const [passport, setPassport] = useState<EmployeePassport | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    let active = true;
    getEmployeePassport(employee.id).then((data) => { if (active) { setPassport(data); setLoading(false); } });
    return () => { active = false; };
  }, [employee.id]);
  return <Modal title="Employee Safety Passport" onClose={onClose}>
    <div className="emp-form">
      <div className="emp-passport-head">
         {passport?.details.photoUrl ? <img className="emp-avatar emp-avatar-lg emp-avatar-photo" src={passport.details.photoUrl} alt="" /> : <span className="emp-avatar emp-avatar-lg" aria-hidden="true">{initials(employee.name)}</span>}
        <div>
          <h3>{passport?.employee.name ?? employee.name}</h3>
          <p><span className="emp-code">{passport?.employee.code ?? employee.code}</span>{passport?.employee.department ? ` · ${passport.employee.department}` : ''}{passport?.employee.location ? ` · ${passport.employee.location}` : ''}</p>
        </div>
        <span className={`dash-status ${employee.active ? 'dash-status-closed' : 'dash-status-open'}`}>{employee.active ? 'Active' : 'Inactive'}</span>
      </div>
      {loading && <p className="emp-hint">Loading passport…</p>}
      {!loading && !passport && <p className="emp-hint">Passport data is not available right now.</p>}
      {!loading && passport && <>
        <div className="emp-passport-row"><span>Joined</span><b>{dateFormat.format(new Date(passport.employee.createdAt))}</b></div>
        {editing ? <PassportDetailsForm passport={passport} onSaved={() => { setEditing(false); setLoading(true); getEmployeePassport(employee.id).then((data) => { setPassport(data); setLoading(false); }); }} /> : <>
          <div className="emp-passport-row"><span>Designation</span><b>{passport.details.designation || 'Not on record'}</b></div>
          <div className="emp-passport-row"><span>Skill grade</span><b>{passport.details.skillGrade || 'Not on record'}</b></div>
          <div className="emp-passport-row"><span>Safety pass validity</span><b>{passport.details.validUntil || 'Not on record'}</b></div>
          <button type="button" className="emp-toggle" onClick={() => setEditing(true)}>Edit passport details</button>
        </>}
        <h4 className="emp-passport-section">Rewards & Recognition ({passport.rewards.length})</h4>
        {passport.rewards.length === 0
          ? <p className="emp-hint">No recognition recorded yet.</p>
          : <ul className="emp-passport-list">{passport.rewards.map((reward) => <li key={reward.id}>
              <b>{reward.title}</b>
              <span>{[reward.locationName, dateFormat.format(new Date(reward.createdAt))].filter(Boolean).join(' · ')}</span>
              {reward.description && <p>{reward.description}</p>}
            </li>)}</ul>}
      </>}
    </div>
  </Modal>;
}

type ModalState = { kind: 'add' } | { kind: 'bulk' } | { kind: 'bulk-update' } | { kind: 'transfer'; employee: EmployeeRow } | { kind: 'passport'; employee: EmployeeRow } | { kind: 'edit'; employee: EmployeeRow } | null;

export function EmployeeManagement({ directory, passportView = false }: { directory: EmployeeDirectory | null; passportView?: boolean }) {
  const [search, setSearch] = useState('');
  const [locationFilter, setLocationFilter] = useState('all');
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [modal, setModal] = useState<ModalState>(null);
  const connected = directory !== null;
  const employees = directory?.employees ?? [];
  const activeEmployees = employees.filter((e) => !e.archived);
  const archivedEmployees = employees.filter((e) => e.archived);
  const shown = tab === 'active' ? activeEmployees : archivedEmployees;

  const query = search.trim().toLowerCase();
  const filtered = shown.filter((employee) => {
    if (locationFilter !== 'all' && employee.location !== locationFilter) return false;
    if (!query) return true;
    return employee.name.toLowerCase().includes(query) || employee.code.toLowerCase().includes(query)
      || (employee.department ?? '').toLowerCase().includes(query);
  });

  return <>
    <div className="owner-page-heading">
      <div>
        <div className="owner-eyebrow">EMPLOYEE MANAGEMENT</div>
        <h1>{passportView ? 'Employee Passport' : 'Master Employee'}</h1>
        <p>{passportView ? 'Review, edit, transfer, archive and manage employee passport data.' : 'Create and manage the master employee list, assignments and photos.'}</p>
      </div>
      <div className="emp-head-actions">
        <button className="owner-button owner-button-secondary" type="button" onClick={() => setModal({ kind: 'bulk-update' })} disabled={!connected}>Bulk Update Names</button>
        <button className="owner-button owner-button-secondary" type="button" onClick={() => setModal({ kind: 'bulk' })} disabled={!connected} title={connected ? 'Import many employees at once' : 'Connect the database first'}>
          <FileUp size={16} /> Bulk Import
        </button>
        <button className="owner-button owner-button-primary" type="button" onClick={() => setModal({ kind: 'add' })} disabled={!connected} title={connected ? 'Add a new employee' : 'Connect the database first'}>
          <Plus size={17} /> Add Employee
        </button>
      </div>
    </div>

    <div className="emp-tabs" role="tablist">
      <button type="button" role="tab" aria-selected={tab === 'active'} className={tab === 'active' ? 'is-active' : ''} onClick={() => setTab('active')}>Employees ({activeEmployees.length})</button>
      <button type="button" role="tab" aria-selected={tab === 'archived'} className={tab === 'archived' ? 'is-active' : ''} onClick={() => setTab('archived')}>Archived ({archivedEmployees.length})</button>
    </div>

    <section className="owner-card owner-table-card">
      <div className="owner-table-tools emp-tools">
        <label className="owner-table-search"><Search size={17} /><input aria-label="Search employees" placeholder="Search by name, code or department..." value={search} onChange={(event) => setSearch(event.target.value)} disabled={!connected} /></label>
        {directory && directory.locations.length > 1 && <label className="emp-loc-filter">
          <span className="dash-sr-only">Filter by location</span>
          <select value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)} aria-label="Filter by location">
            <option value="all">All locations</option>
            {directory.locations.map((location) => <option key={location.id} value={location.name}>{location.name}</option>)}
          </select>
        </label>}
        <span className="owner-count">{connected ? `${filtered.length} shown` : 'No data'}</span>
      </div>

      {!connected || filtered.length === 0
        ? <div className="owner-empty"><span><UsersRound size={22} /></span><h3>{connected ? (query || locationFilter !== 'all' ? 'No employees match your filters' : tab === 'archived' ? 'No archived employees' : 'No employees yet') : 'No employees to show'}</h3><p>{connected ? (query || locationFilter !== 'all' ? 'Try a different search or filter.' : tab === 'archived' ? 'Archived employees will appear here.' : 'Add employees with the buttons above.') : 'Employees will appear when company data is connected.'}</p></div>
        : <div className="owner-table-scroll">
            <table className="emp-table">
              <thead><tr><th>Employee</th><th>Employee code</th><th>Department</th><th>Location</th><th>Status</th><th><span className="dash-sr-only">Actions</span></th></tr></thead>
              <tbody>
                {filtered.map((employee) => <tr key={employee.id}>
                       <td><span className="emp-person">{employee.photoUrl ? <img className="emp-avatar emp-avatar-photo" src={employee.photoUrl} alt="" /> : <span className="emp-avatar" aria-hidden="true">{initials(employee.name)}</span>}<span className="emp-person-name">{employee.name}</span></span></td>
                  <td><span className="emp-code">{employee.code}</span></td>
                  <td>{employee.department ?? '—'}</td>
                  <td>{employee.location ?? '—'}</td>
                  <td><span className={`dash-status ${employee.active ? 'dash-status-closed' : 'dash-status-open'}`}>{employee.active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <div className="emp-row-actions">
                      <button type="button" className="emp-toggle" onClick={() => setModal({ kind: 'passport', employee })}><IdCard size={13} /> Passport</button>
                      {tab === 'active' && <>
                         <button type="button" className="emp-toggle" onClick={() => setModal({ kind: 'edit', employee })}>Edit</button>
                        <button type="button" className="emp-toggle" onClick={() => setModal({ kind: 'transfer', employee })}><ArrowLeftRight size={13} /> Transfer</button>
                        <form action={setEmployeeActive}>
                          <input type="hidden" name="id" value={employee.id} />
                          <input type="hidden" name="active" value={String(!employee.active)} />
                          <button type="submit" className="emp-toggle">{employee.active ? 'Deactivate' : 'Activate'}</button>
                        </form>
                        {directory?.archivalReady && <form action={setEmployeeArchived}>
                          <input type="hidden" name="id" value={employee.id} />
                          <input type="hidden" name="archived" value="true" />
                          <button type="submit" className="emp-toggle emp-toggle-muted"><Archive size={13} /> Archive</button>
                        </form>}
                        <form action={deleteEmployee} onSubmit={(event) => { if (!window.confirm(`Delete ${employee.name}? This cannot be undone.`)) event.preventDefault(); }}>
                          <input type="hidden" name="id" value={employee.id} />
                          <button type="submit" className="emp-toggle emp-toggle-danger"><Trash2 size={13} /> Delete</button>
                        </form>
                      </>}
                      {tab === 'archived' && <form action={setEmployeeArchived}>
                        <input type="hidden" name="id" value={employee.id} />
                        <input type="hidden" name="archived" value="false" />
                        <button type="submit" className="emp-toggle"><ArchiveRestore size={13} /> Restore</button>
                      </form>}
                    </div>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>}
    </section>

    {modal?.kind === 'add' && directory && <AddEmployeeDialog directory={directory} onClose={() => setModal(null)} />}
    {modal?.kind === 'bulk-update' && <BulkUpdateDialog onClose={() => setModal(null)} />}
    {modal?.kind === 'bulk' && <BulkImportDialog onClose={() => setModal(null)} />}
    {modal?.kind === 'transfer' && directory && <TransferDialog directory={directory} employee={modal.employee} onClose={() => setModal(null)} />}
     {modal?.kind === 'edit' && directory && <EditEmployeeDialog employee={modal.employee} directory={directory} onClose={() => setModal(null)} />}
    {modal?.kind === 'passport' && <PassportDialog employee={modal.employee} onClose={() => setModal(null)} />}
  </>;
}
