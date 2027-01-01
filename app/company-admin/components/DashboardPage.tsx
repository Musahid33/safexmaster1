import Link from 'next/link';
import { ClipboardList, HardHat, Search, TriangleAlert, UsersRound } from 'lucide-react';
import type { DashboardData } from '@/lib/server/dashboard-stats';

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

const STATUS_LABEL: Record<string, string> = { open: 'Open', in_progress: 'In progress', closed: 'Closed' };

export function DashboardPage({ data, selectedLocation, preview = false }: { data: DashboardData | null; selectedLocation: string; preview?: boolean }) {
  const connected = data !== null;
  const stats = data?.stats ?? { employees: 0, openHazards: 0, openNearMisses: 0, openObservations: 0 };
  const cards = [
    { label: 'Total Employees', value: stats.employees, icon: UsersRound, tone: 'tone-0' },
    { label: 'Open Hazards', value: stats.openHazards, icon: TriangleAlert, tone: 'tone-1' },
    { label: 'Open Near Miss', value: stats.openNearMisses, icon: Search, tone: 'tone-2' },
    { label: 'Open Safety Observations', value: stats.openObservations, icon: HardHat, tone: 'tone-3' }
  ];

  return <>
    <div className="owner-page-heading dash-heading">
      <div>
        <div className="owner-eyebrow">WORKSPACE <span> / </span> DASHBOARD</div>
        <h1>Dashboard</h1>
        <p>Your company’s safety workspace, at a glance.</p>
      </div>

    </div>
    {!connected && <div className="dash-note" role="status">Data is not connected yet — counts will appear once the database is linked.</div>}

    <div className="dash-stats">
      {cards.map(({ label, value, icon: Icon, tone }) => <div className="owner-stat dash-stat" key={label}>
        <div className="owner-stat-top"><span className={`owner-stat-icon ${tone}`}><Icon size={19} /></span></div>
        <p>{label}</p>
        <strong>{connected ? value : '—'}</strong>
      </div>)}
    </div>

    <section className="owner-card dash-card">
      <div className="owner-card-header"><div><h2>Recent reports</h2><p>Latest reports from your locations.</p></div><Link className="owner-text-link" href={preview ? "/company-console-preview/reports" : "/company-admin/reports"}>View all</Link></div>
      {data && data.recent.length > 0
        ? <ul className="dash-recent">
            {data.recent.map((report) => <li key={report.id}>
              <span className="dash-recent-type"><ClipboardList size={15} aria-hidden="true" />{report.type}</span>
              <span className="dash-recent-desc">{report.description || '—'}</span>
              <span className="dash-recent-meta">{report.locationName} · {dateFormat.format(new Date(report.createdAt))}</span>
              <span className={`dash-status dash-status-${report.status}`}>{STATUS_LABEL[report.status] ?? report.status}</span>
            </li>)}
          </ul>
        : <div className="owner-empty"><span><ClipboardList size={22} /></span><h3>No reports to show</h3><p>{connected ? 'No reports have been submitted yet.' : 'Reports will appear here once company data is connected.'}</p></div>}
    </section>

    <div className="owner-section-heading"><div><h2>Site-wise summary</h2><p>Month-wise safety activity for {selectedLocation === 'all' ? 'all locations' : 'the selected location'}.</p></div></div>
    {data && data.summary.length > 0
      ? data.summary.map((location) => <section className="owner-card dash-card" key={location.id}>
          <div className="owner-card-header"><div><h2>{location.name}</h2><p>Last {location.months.length} months.</p></div></div>
          <div className="owner-table-scroll">
            <table className="dash-summary-table">
              <thead><tr><th>Month</th><th>Near Miss</th><th>Hazard</th><th>Safety Observation</th><th>Trainings Conducted</th><th>Rewards</th></tr></thead>
              <tbody>
                {location.months.map((month) => <tr key={month.key}>
                  <td>{month.label}</td>
                  <td>{month.nearMiss}</td>
                  <td>{month.hazard}</td>
                  <td>{month.observation}</td>
                  <td>{month.trainings}</td>
                  <td>{month.rewards}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>)
      : <section className="owner-card dash-card"><div className="owner-empty"><span><ClipboardList size={22} /></span><h3>No summary to show</h3><p>{connected ? 'No locations found for this company yet.' : 'The site-wise summary will appear once company data is connected.'}</p></div></section>}
  </>;
}
