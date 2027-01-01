'use client';

import { useActionState } from 'react';
import { savePayrollEmployeeId } from './salary-actions';

type Employee = { id: string; name: string; code: string; active: boolean };
const initial = { error: '', success: '' };

function EmployeeRow({ employee }: { employee: Employee }) {
  const [state, action, pending] = useActionState(savePayrollEmployeeId, initial);
  return <tr>
    <td><strong>{employee.name}</strong></td>
    <td><form action={action} className="payroll-id-form"><input type="hidden" name="employee_id" value={employee.id} /><input name="employee_code" defaultValue={employee.code} placeholder="EMP-1001" required maxLength={32} aria-label={`Employee ID for ${employee.name}`} /><button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save ID'}</button></form>{state.error && <small className="salary-login-error">{state.error}</small>}{state.success && <small className="salary-success">{state.success}</small>}</td>
    <td><span className={employee.active ? 'payroll-status active' : 'payroll-status'}>{employee.active ? 'Active' : 'Inactive'}</span></td>
  </tr>;
}

export function PayrollEmployeeMaster({ employees }: { employees: Employee[] }) {
  return <section className="salary-panel">
    <div className="salary-panel-heading"><div><h2>Payroll employee IDs</h2><p>These IDs must match the <code>employee_id</code> column in the monthly Excel sheet.</p></div><strong>{employees.length} employee(s)</strong></div>
    {employees.length ? <div className="salary-table-wrap"><table className="salary-table"><thead><tr><th>Employee</th><th>Employee ID *</th><th>Status</th></tr></thead><tbody>{employees.map(employee => <EmployeeRow key={employee.id} employee={employee} />)}</tbody></table></div> : <div className="salary-empty"><strong>No employees in Master Employee</strong><p>Add employees in Master Employee first, then assign their payroll IDs here.</p></div>}
  </section>;
}
