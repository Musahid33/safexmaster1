'use client';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Award, CalendarDays, ClipboardList, FileText, GraduationCap, Megaphone, Plus, Search, X } from 'lucide-react';
import type { CircularRow, EventRow, RewardRow, TrainingRecordRow, TrainingRow } from '@/lib/server/console-data';
import type { Named } from '@/lib/server/console-data';
import { addCircular, addEvent, addReward, addTraining, addTrainingRecord, setCircularPublished } from '../console-actions';

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const dateTimeFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) { if (event.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="emp-modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="emp-modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="emp-modal-head"><h2>{title}</h2><button type="button" className="emp-modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button></div>
      {children}
    </div>
  </div>;
}

function LocationSelect({ locations }: { locations: Named[] }) {
  return <label>Location
    <select name="location_id" defaultValue="">
      <option value="">— All locations —</option>
      {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
    </select>
  </label>;
}

type FormAction = (prev: { error: string; success: string }, form: FormData) => Promise<{ error: string; success: string }>;

function useFormModal(action: FormAction, onClose: () => void) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(action, { error: '', success: '' });
  useEffect(() => { if (state.success) { router.refresh(); onClose(); } }, [state.success, router, onClose]);
  return { state, formAction, pending };
}

function PageShell({ eyebrow, title, description, actionLabel, onAdd, connected, children }: {
  eyebrow: string; title: string; description: string; actionLabel: string; onAdd: () => void; connected: boolean; children: React.ReactNode;
}) {
  return <>
    <div className="owner-page-heading">
      <div>
        <div className="owner-eyebrow">{eyebrow} <span> / </span> {title.toUpperCase()}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <button className="owner-button owner-button-primary" type="button" onClick={onAdd} disabled={!connected} title={connected ? actionLabel : 'Connect the database first'}><Plus size={17} /> {actionLabel}</button>
    </div>
    <section className="owner-card owner-table-card">{children}</section>
  </>;
}

function EmptyList({ connected, noun, icon: Icon }: { connected: boolean; noun: string; icon: typeof FileText }) {
  return <div className="owner-empty"><span><Icon size={22} /></span><h3>{connected ? `No ${noun} yet` : `No ${noun} to show`}</h3><p>{connected ? 'Add one with the button above.' : 'They will appear when company data is connected.'}</p></div>;
}

const TRAINING_KIND_COPY = {
  video: { title: 'Training Videos', description: 'Video training links shown on the worker portal.', action: 'Add Video', empty: 'training videos' },
  module: { title: 'Training Modules', description: 'PPT, PDF, DOC, image and HTML modules shown on the worker portal.', action: 'Add Module', empty: 'training modules' }
} as const;

/**
 * Training Management / Training Videos / Training Modules. Training material is company-wide
 * (there is no location selector); `fixedKind` narrows the page to videos or modules.
 */
export function TrainingPage({ rows, fixedKind }: { rows: TrainingRow[] | null; fixedKind?: 'video' | 'module' }) {
  const [adding, setAdding] = useState(false);
  const connected = rows !== null;
  const list = rows === null ? null : (fixedKind ? rows.filter((row) => row.kind === fixedKind) : rows);
  const copy = fixedKind ? TRAINING_KIND_COPY[fixedKind] : { title: 'Training Management', description: 'View and create training for your workforce across all locations.', action: 'Create Training', empty: 'training' };
  return <>
    <PageShell eyebrow="TRAINING MANAGEMENT" title={copy.title} description={copy.description} actionLabel={copy.action} onAdd={() => setAdding(true)} connected={connected}>
      {!connected || !list || list.length === 0 ? <EmptyList connected={connected} noun={copy.empty} icon={GraduationCap} />
        : <div className="owner-table-scroll"><table className="emp-table">
            <thead><tr><th>Training</th><th>Type</th><th>Link</th><th>Created</th><th>Status</th></tr></thead>
            <tbody>{list.map((row) => <tr key={row.id}>
              <td><b>{row.title}</b>{row.description ? <small className="rpt-sub">{row.description}</small> : null}</td>
              <td>{row.kind === 'video' ? 'Video' : `Module${row.format ? ` · ${row.format.toUpperCase()}` : ''}`}</td>
              <td>{row.resourceUrl ? <a href={row.resourceUrl} target="_blank" rel="noopener noreferrer" title="Open link">Open ↗</a> : '—'}</td>
              <td className="rpt-date">{dateFormat.format(new Date(row.createdAt))}</td>
              <td><span className={`dash-status ${row.status === 'published' ? 'dash-status-closed' : 'dash-status-in_progress'}`}>{row.status}</span></td>
            </tr>)}</tbody>
          </table></div>}
    </PageShell>
    {adding && <TrainingModal fixedKind={fixedKind} onClose={() => setAdding(false)} />}
  </>;
}

function TrainingModal({ fixedKind, onClose }: { fixedKind?: 'video' | 'module'; onClose: () => void }) {
  const { state, formAction, pending } = useFormModal(addTraining, onClose);
  const [kind, setKind] = useState<'video' | 'module'>(fixedKind ?? 'video');
  return <Modal title={fixedKind === 'video' ? 'Add Training Video' : fixedKind === 'module' ? 'Add Training Module' : 'Create Training'} onClose={onClose}>
    <form action={formAction} className="emp-form">
      <label>Training name
        <input name="title" placeholder="e.g. Working at Heights" required maxLength={200} autoFocus />
      </label>
      {fixedKind
        ? <input type="hidden" name="kind" value={fixedKind} />
        : <label>Type
            <select name="kind" value={kind} onChange={(event) => setKind(event.target.value === 'module' ? 'module' : 'video')}>
              <option value="video">Video</option>
              <option value="module">Module</option>
            </select>
          </label>}
      {kind === 'module' && <label>Format
        <select name="format" defaultValue="pdf">
          <option value="ppt">PPT</option>
          <option value="pdf">PDF</option>
          <option value="doc">DOC</option>
          <option value="image">Image</option>
          <option value="html">HTML</option>
        </select>
      </label>}
      <label>{kind === 'video' ? 'Video link' : 'Module link'} (https://)
        <input name="resource_url" type="url" inputMode="url" placeholder="https://example.com/training" required maxLength={2000} />
      </label>
      <label>Description (optional)
        <textarea name="description" rows={2} maxLength={1000} placeholder="What does this material cover?" />
      </label>
      <label className="emp-check"><input type="checkbox" name="publish" defaultChecked /> Publish immediately</label>
      {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
      <div className="emp-modal-actions">
        <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  </Modal>;
}

/** "View Training Records": every employee's training records across all locations. */
export function TrainingRecordsPage({ rows, employees, trainings }: { rows: TrainingRecordRow[] | null; employees: Named[]; trainings: Named[] }) {
  const [adding, setAdding] = useState(false);
  const connected = rows !== null;
  return <>
    <PageShell eyebrow="TRAINING MANAGEMENT" title="View Training Records" description="Employee training records from every location. Workers check the same records from the portal by Employee Code." actionLabel="Add Training Record" onAdd={() => setAdding(true)} connected={connected}>
      {!connected || rows.length === 0 ? <EmptyList connected={connected} noun="training records" icon={ClipboardList} />
        : <div className="owner-table-scroll"><table className="emp-table">
            <thead><tr><th>Employee</th><th>Training</th><th>Hours</th><th>Venue</th><th>Date</th><th>Trainer</th><th>Status</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id}>
              <td><b>{row.employeeName}</b><small className="rpt-sub">{row.employeeCode}</small></td>
              <td>{row.title}</td>
              <td>{row.hours}</td>
              <td>{row.venue ?? '—'}</td>
              <td className="rpt-date">{row.heldOn ? dateFormat.format(new Date(`${row.heldOn}T00:00:00Z`)) : '—'}</td>
              <td>{row.trainer ?? '—'}</td>
              <td><span className={`dash-status ${row.status === 'completed' ? 'dash-status-closed' : 'dash-status-in_progress'}`}>{row.status}</span></td>
            </tr>)}</tbody>
          </table></div>}
    </PageShell>
    {adding && <TrainingRecordModal employees={employees} trainings={trainings} onClose={() => setAdding(false)} />}
  </>;
}

function TrainingRecordModal({ employees, trainings, onClose }: { employees: Named[]; trainings: Named[]; onClose: () => void }) {
  const { state, formAction, pending } = useFormModal(addTrainingRecord, onClose);
  return <Modal title="Add Training Record" onClose={onClose}>
    <form action={formAction} className="emp-form">
      <label>Employee
        <select name="user_id" required defaultValue="">
          <option value="">— Select —</option>
          {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
        </select>
      </label>
      <label>Training name
        <input name="title" placeholder="e.g. Working at Heights" required maxLength={200} />
      </label>
      <label>Link to training item (optional)
        <select name="training_id" defaultValue="">
          <option value="">— None —</option>
          {trainings.map((training) => <option key={training.id} value={training.id}>{training.name}</option>)}
        </select>
      </label>
      <div className="form-two-column">
        <label>Hours
          <input name="hours" type="number" min={0} max={1000} step="0.5" required placeholder="e.g. 2" />
        </label>
        <label>Date
          <input name="held_on" type="date" required />
        </label>
      </div>
      <label>Venue
        <input name="venue" maxLength={200} placeholder="e.g. Training Hall" />
      </label>
      <label>Trainer
        <input name="trainer" maxLength={200} placeholder="e.g. Safety Officer" />
      </label>
      <label>Status
        <select name="status" defaultValue="completed">
          <option value="completed">Completed</option>
          <option value="pending">Pending</option>
        </select>
      </label>
      {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
      <div className="emp-modal-actions">
        <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  </Modal>;
}

export function RewardsPage({ rows, locations, employees }: { rows: RewardRow[] | null; locations: Named[]; employees: Named[] }) {
  const [adding, setAdding] = useState(false);
  const connected = rows !== null;
  return <>
    <PageShell eyebrow="REWARD & RECOGNITION" title="Reward & Recognition Gallery" description="Recognise safe behaviour across your locations." actionLabel="Add Reward" onAdd={() => setAdding(true)} connected={connected}>
      {!connected || rows.length === 0 ? <EmptyList connected={connected} noun="rewards" icon={Award} />
        : <div className="owner-table-scroll"><table className="emp-table">
            <thead><tr><th>Recognition</th><th>Recipient</th><th>Location</th><th>Date</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id}>
              <td><b>{row.title}</b>{row.description ? <small className="rpt-sub">{row.description}</small> : null}</td>
              <td>{row.recipientName ?? '—'}</td>
              <td>{row.locationName ?? 'All locations'}</td>
              <td className="rpt-date">{dateFormat.format(new Date(row.createdAt))}</td>
            </tr>)}</tbody>
          </table></div>}
    </PageShell>
    {adding && <RewardModal locations={locations} employees={employees} onClose={() => setAdding(false)} />}
  </>;
}

function RewardModal({ locations, employees, onClose }: { locations: Named[]; employees: Named[]; onClose: () => void }) {
  const { state, formAction, pending } = useFormModal(addReward, onClose);
  return <Modal title="Add Reward" onClose={onClose}>
    <form action={formAction} className="emp-form">
      <label>Title<input name="title" placeholder="e.g. Safety Star of the Month" required maxLength={200} autoFocus /></label>
      <label>Recipient (employee)
        <select name="recipient_user_id" defaultValue="">
          <option value="">— None —</option>
          {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
        </select>
      </label>
      <LocationSelect locations={locations} />
      <label>Description<textarea name="description" rows={3} maxLength={1000} placeholder="What did they do well?" /></label>
      {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
      <div className="emp-modal-actions">
        <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Saving…' : 'Add Reward'}</button>
      </div>
    </form>
  </Modal>;
}

export function EventsPage({ rows, locations }: { rows: EventRow[] | null; locations: Named[] }) {
  const [adding, setAdding] = useState(false);
  const connected = rows !== null;
  return <>
    <PageShell eyebrow="COMMUNICATIONS" title="Events" description="Company events and safety activities." actionLabel="Add Event" onAdd={() => setAdding(true)} connected={connected}>
      {!connected || rows.length === 0 ? <EmptyList connected={connected} noun="events" icon={CalendarDays} />
        : <div className="owner-table-scroll"><table className="emp-table">
            <thead><tr><th>Event</th><th>Location</th><th>Date</th><th>Status</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id}>
              <td><b>{row.title}</b>{row.description ? <small className="rpt-sub">{row.description}</small> : null}</td>
              <td>{row.locationName ?? 'All locations'}</td>
              <td className="rpt-date">{row.startsAt ? dateTimeFormat.format(new Date(row.startsAt)) : dateFormat.format(new Date(row.createdAt))}</td>
              <td><span className={`dash-status ${row.status === 'published' ? 'dash-status-closed' : 'dash-status-in_progress'}`}>{row.status}</span></td>
            </tr>)}</tbody>
          </table></div>}
    </PageShell>
    {adding && <EventModal locations={locations} onClose={() => setAdding(false)} />}
  </>;
}

function EventModal({ locations, onClose }: { locations: Named[]; onClose: () => void }) {
  const { state, formAction, pending } = useFormModal(addEvent, onClose);
  return <Modal title="Add Event" onClose={onClose}>
    <form action={formAction} className="emp-form">
      <label>Title<input name="title" placeholder="e.g. Safety Week Inauguration" required maxLength={200} autoFocus /></label>
      <label>Date & time<input name="starts_at" type="datetime-local" /></label>
      <LocationSelect locations={locations} />
      <label>Description<textarea name="description" rows={3} maxLength={1000} placeholder="What is this event about?" /></label>
      {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
      <div className="emp-modal-actions">
        <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Saving…' : 'Add Event'}</button>
      </div>
    </form>
  </Modal>;
}

export function CircularsPage({ rows }: { rows: CircularRow[] | null }) {
  const [adding, setAdding] = useState(false);
  const router = useRouter();
  const connected = rows !== null;
  return <>
    <PageShell eyebrow="COMMUNICATIONS" title="Circulars & Notices" description="Updates shared with your workforce." actionLabel="Publish Circular / Notice" onAdd={() => setAdding(true)} connected={connected}>
      {!connected || rows.length === 0 ? <EmptyList connected={connected} noun="circulars or notices" icon={Megaphone} />
        : <div className="owner-table-scroll"><table className="emp-table">
            <thead><tr><th>Title</th><th>Type</th><th>Date</th><th>Status</th><th><span className="dash-sr-only">Actions</span></th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id}>
              <td><b>{row.title}</b>{row.body ? <small className="rpt-sub">{row.body}</small> : null}</td>
              <td style={{ textTransform: 'capitalize' }}>{row.kind}</td>
              <td className="rpt-date">{dateFormat.format(new Date(row.createdAt))}</td>
              <td><span className={`dash-status ${row.published ? 'dash-status-closed' : 'dash-status-in_progress'}`}>{row.published ? 'Published' : 'Draft'}</span></td>
              <td><form action={async (form) => { await setCircularPublished(form); router.refresh(); }}>
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="publish" value={String(!row.published)} />
                <button type="submit" className="emp-toggle">{row.published ? 'Unpublish' : 'Publish'}</button>
              </form></td>
            </tr>)}</tbody>
          </table></div>}
    </PageShell>
    {adding && <CircularModal onClose={() => setAdding(false)} />}
  </>;
}

function CircularModal({ onClose }: { onClose: () => void }) {
  const { state, formAction, pending } = useFormModal(addCircular, onClose);
  return <Modal title="Publish Circular / Notice" onClose={onClose}>
    <form action={formAction} className="emp-form">
      <label>Type
        <select name="kind" defaultValue="circular"><option value="circular">Circular</option><option value="notice">Notice</option></select>
      </label>
      <label>Title<input name="title" placeholder="e.g. Revised PPE Policy" required maxLength={200} autoFocus /></label>
      <label>Message<textarea name="body" rows={4} maxLength={2000} placeholder="Write the announcement..." /></label>
      <label className="emp-check"><input type="checkbox" name="publish" defaultChecked /> Publish immediately</label>
      {state.error && <div className="emp-form-error" role="alert">{state.error}</div>}
      <div className="emp-modal-actions">
        <button type="button" className="owner-button owner-button-secondary" onClick={onClose}>Cancel</button>
        <button type="submit" className="owner-button owner-button-primary" disabled={pending}>{pending ? 'Saving…' : 'Publish'}</button>
      </div>
    </form>
  </Modal>;
}
