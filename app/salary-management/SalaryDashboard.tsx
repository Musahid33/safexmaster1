'use client';

import { useActionState, useState } from 'react';
import { importSalaryMonth, type SalaryImportState } from './salary-actions';

type Employee = { id: string; code: string; name: string };
type Location = { id: string; name: string };
const initial: SalaryImportState = { error: '', success: '', imported: 0 };

export function SalaryDashboard({ employees, locations, companyName = 'Your Company', logoUrl = null }: { employees: Employee[]; locations: Location[]; companyName?: string; logoUrl?: string | null }) {
  const [state, action, pending] = useActionState(importSalaryMonth, initial);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));

  async function readFile(file?: File) {
    if (!file) return;
    setFileName(file.name);
    const lines = (await file.text()).split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return setRows([]);
    const parse = (line: string) => line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map(value => value.replace(/^"|"$/g, '').trim());
    const headers = parse(lines[0]).map(value => value.toLowerCase());
    setRows(lines.slice(1).map(line => {
      const values = parse(line);
      return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']));
    }));
  }

  function submitRows(form: FormData) {
    const byCode = new Map(employees.map(employee => [employee.code.toLowerCase(), employee.id]));
    const normalized = rows.map(row => ({
      employeeId: byCode.get(String(row.employee_id ?? row.employee_code ?? '').toLowerCase()) ?? '',
      daysWorked: Number(row.days_worked ?? 0),
      earnings: [
        ['Basic', row.basic], ['HRA', row.hra], ['Allowance', row.allowance]
      ].filter(([, amount]) => amount !== undefined && amount !== '').map(([head, amount]) => ({ head, amount: Number(amount) })),
      deductions: [
        ['PF', row.pf], ['Tax', row.tax], ['Other deductions', row.other_deductions]
      ].filter(([, amount]) => amount !== undefined && amount !== '').map(([head, amount]) => ({ head, amount: Number(amount) })),
      netPay: Number(row.net_pay ?? 0), paidOn: row.paid_on || undefined
    }));
    form.set('rows', JSON.stringify(normalized));
    form.set('month', month);
    return action(form);
  }

  return <>
    <section className="salary-panel">
      <div className="salary-panel-heading"><div><h2>Employee Master List (Payroll)</h2><p>Assign mandatory Employee IDs before uploading salary data.</p></div><a className="salary-secondary salary-link-button" href="/salary-management/employees">Open payroll master</a></div>
    </section>
    <section className="salary-panel">
      <div className="salary-panel-heading"><div><h2>View Reports</h2><p>Review the last six months of uploaded salary data.</p></div><a className="salary-secondary salary-link-button" href="/salary-management/reports">Open reports</a></div>
    </section>
    <section className="salary-panel">
      <div className="salary-panel-heading"><div><h2>Upload monthly salary data</h2><p>Choose a location and month, then upload the Excel-compatible CSV.</p></div><span className="salary-six-month-note">Last 6 months retained</span></div>
      <form action={submitRows} className="salary-upload-form">
        <label>Location<select name="location_id"><option value="">All locations</option>{locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
        <label>Salary month<input type="month" value={month} onChange={event => setMonth(event.target.value)} required /></label>
        <label className="salary-file-label">Excel / CSV file<input type="file" accept=".csv,text/csv,.xlsx" onChange={event => void readFile(event.target.files?.[0])} required /><span>{fileName || 'Choose file'}</span></label>
        <button type="submit" disabled={pending || !rows.length}>{pending ? 'Submitting…' : 'Submit monthly salary'}</button>
      </form>
      <p className="salary-template-help">Template columns: <code>employee_id, days_worked, basic, hra, allowance, pf, tax, other_deductions, net_pay, paid_on</code>. Employee ID must match the Master Employee code.</p>
      {state.error && <p className="salary-login-error" role="alert">{state.error}</p>}
      {state.success && <p className="salary-success" role="status">{state.success}</p>}
    </section>
    <section className="salary-panel">
      <div className="salary-panel-heading"><div><h2>View salary slip</h2><p>Enter a Master Employee ID and download the generated PDF.</p></div></div>
      <form className="salary-lookup-form" method="get" action="/salary-management/slip">
        <label>Employee ID<input name="employee_id" placeholder="e.g. EMP-1001" required /></label>
        <label>Month<input type="month" name="month" defaultValue={month} required /></label>
        <button type="submit">View / Download PDF</button>
      </form>
    </section>
    <section className="salary-panel">
      <div className="salary-panel-heading"><div><h2>Design your salary slip</h2><p>Saved designs will be used for future generated slips.</p></div><button type="button" className="salary-secondary" disabled>Open designer</button></div>
      <div className="salary-slip-sample">
        <div className="salary-slip-sample-header">
          {logoUrl ? <img src={logoUrl} alt={`${companyName} logo`} /> : <span className="salary-logo-placeholder">LOGO</span>}
          <div><strong>{companyName}</strong><small>Safety Management System</small><small>Company address and contact details</small></div>
          <b>SALARY SLIP<br /><small>December 2026</small></b>
        </div>
        <div className="salary-slip-sample-meta"><span><b>Employee Name</b> Sample Employee</span><span><b>Employee ID</b> EMP-1001</span><span><b>Department</b> Operations</span><span><b>Location</b> All locations</span></div>
        <div className="salary-slip-sample-tables"><div><b>EARNINGS</b><span>Basic salary <em>₹ 30,000</em></span><span>House rent allowance <em>₹ 12,000</em></span><span>Gross earnings <em>₹ 42,000</em></span></div><div><b>DEDUCTIONS</b><span>Provident fund <em>₹ 1,800</em></span><span>Professional tax <em>₹ 200</em></span><span>Total deductions <em>₹ 2,000</em></span></div></div>
        <div className="salary-slip-sample-net"><span>NET PAY</span><strong>₹ 40,000</strong><small>Computer generated salary slip</small></div>
        <div className="salary-slip-sample-footer"><span>Authorized signatory</span><span>This document is system generated and does not require a physical signature.</span></div>
      </div>
    </section>
  </>;
}
