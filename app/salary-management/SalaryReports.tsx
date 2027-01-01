'use client';

import { useMemo, useState } from 'react';

type ReportRow = { id: string; employeeId: string; employeeName: string; location: string; month: string; daysWorked: number; netPay: number; status: string };
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export function SalaryReports({ rows }: { rows: ReportRow[] }) {
  const [month, setMonth] = useState('all');
  const [location, setLocation] = useState('all');
  const [search, setSearch] = useState('');
  const locations = [...new Set(rows.map(row => row.location))].sort();
  const months = [...new Set(rows.map(row => row.month))].sort().reverse();
  const filtered = useMemo(() => rows.filter(row =>
    (month === 'all' || row.month === month) &&
    (location === 'all' || row.location === location) &&
    (!search || `${row.employeeId} ${row.employeeName}`.toLowerCase().includes(search.toLowerCase()))
  ), [rows, month, location, search]);

  function download() {
    const header = 'employee_id,employee_name,location,month,days_worked,net_pay,status';
    const csv = [header, ...filtered.map(row => [row.employeeId, row.employeeName, row.location, row.month, row.daysWorked, row.netPay, row.status].map(value => `"${String(value).replaceAll('"', '""')}"`).join(','))].join('\n');
    const link = document.createElement('a');
    link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
    link.download = 'salary-reports-last-6-months.csv';
    link.click();
  }

  return <section className="salary-panel">
    <div className="salary-report-toolbar">
      <input placeholder="Search Employee ID or name" value={search} onChange={event => setSearch(event.target.value)} />
      <select value={month} onChange={event => setMonth(event.target.value)}><option value="all">All months</option>{months.map(value => <option key={value} value={value}>{value}</option>)}</select>
      <select value={location} onChange={event => setLocation(event.target.value)}><option value="all">All locations</option>{locations.map(value => <option key={value} value={value}>{value}</option>)}</select>
      <button type="button" onClick={download}>Download Excel/CSV</button>
    </div>
    <div className="salary-report-count">{filtered.length} uploaded record(s)</div>
    {filtered.length ? <div className="salary-table-wrap"><table className="salary-table"><thead><tr><th>Employee ID</th><th>Employee</th><th>Location</th><th>Month</th><th>Days</th><th>Net pay</th><th>Status</th></tr></thead><tbody>{filtered.map(row => <tr key={row.id}><td><strong>{row.employeeId}</strong></td><td>{row.employeeName}</td><td>{row.location}</td><td>{row.month}</td><td>{row.daysWorked}</td><td>{money.format(row.netPay)}</td><td>{row.status}</td></tr>)}</tbody></table></div> : <div className="salary-empty"><strong>No uploaded salary reports</strong><p>Records submitted from the monthly Excel upload will appear here.</p></div>}
  </section>;
}
