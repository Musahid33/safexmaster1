'use client';

/**
 * Salary Slip dialog — the screen behind the Salary Slip card.
 *
 * It opens on the newest month (the one a worker almost always wants), lets them switch to
 * any single month or to "All months" for the last six, and downloads a real PDF payslip
 * per month. The PDF is generated in the browser, so the app stays frontend-only and the
 * Vercel deploy stays zero-config.
 */
import { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Download, FileText, Wallet, X } from 'lucide-react';
import { useI18n } from './I18nProvider';
import {
  collectSalaries, deductionsOf, downloadSalarySlip, formatRupees, grossOf,
  SALARY_SLIP_MONTHS, type SalarySlipDocument, type SalarySlipRecord
} from '@/lib/salary-slip';


const ALL_MONTHS = 'all';

type Props = {
  /** Salary Slip rows from the passport history; only rows carrying a structured slip render. */
  rows: readonly { date: string; isoDate?: string; title: string; status: string; slip?: SalarySlipRecord['slip'] }[];
  employeeName: string;
  employeeNo: string;
  designation: string;
  department: string;
  companyName: string;
  siteName: string;
  onClose: () => void;
};

export default function SalarySlipDialog({
  rows, employeeName, employeeNo, designation, department, companyName, siteName, onClose
}: Props) {
  const { T } = useI18n();
  const months = useMemo(() => collectSalaries(rows), [rows]);
  // "" while there is nothing to show: opening on the latest month is the requirement, and
  // the latest month is whatever `collectSalaries` sorted to the top (not the wall clock,
  // which would open an empty slip on the 1st of a month before payroll has run).
  const [selection, setSelection] = useState<string>(() => months[0]?.monthKey ?? '');

  const chosen = months.find((month) => month.monthKey === selection);
  const visible: SalarySlipRecord[] = selection === ALL_MONTHS ? months : chosen ? [chosen] : [];

  function documentFor(record: SalarySlipRecord): SalarySlipDocument {
    return {
      companyName, siteName, employeeName, employeeNo, designation, department,
      monthLabel: record.monthLabel, status: record.status,
      paidOn: record.slip.paidOn, slip: record.slip
    };
  }

  return <div className="passport-record-overlay" role="dialog" aria-modal="true" aria-labelledby="salary-slip-title">
    <div className="passport-record-dialog salary-dialog">
      <header>
        <span className="passport-record-icon slate"><Wallet size={21} /></span>
        <div><span>{T('EMPLOYEE PASSPORT / RECORDS')}</span><h2 id="salary-slip-title">{T('Salary Slip')}</h2></div>
        <button type="button" aria-label={T('Close records')} onClick={onClose}><X size={20} /></button>
      </header>

      <div className="salary-toolbar">
        <label className="salary-month-picker">
          <CalendarDays size={16} aria-hidden="true" />
          <select
            value={selection}
            onChange={(event) => setSelection(event.target.value)}
            aria-label={T('Select month')}
            disabled={!months.length}
          >
            {months.map((month) => <option key={month.monthKey} value={month.monthKey}>{month.monthLabel}</option>)}
            <option value={ALL_MONTHS}>{T('All months (last {count})', { count: SALARY_SLIP_MONTHS })}</option>
          </select>
        </label>
        <span className="salary-hint">
          {selection === ALL_MONTHS
            ? T('Showing all {count} slips · tap Download on any month', { count: months.length })
            : T('Latest month opens first')}
        </span>
      </div>

      <div className="salary-scroll">
        {visible.length ? visible.map((record) => <article key={record.monthKey} className="salary-slip">
          <div className="salary-slip-head">
            <span className="salary-slip-icon"><FileText size={17} aria-hidden="true" /></span>
            <div className="salary-slip-head-copy">
              <b>{record.monthLabel}</b>
              <small>{record.slip.daysWorked} {T('days')} · {record.status}</small>
            </div>
            <span className="salary-slip-badge"><CheckCircle2 size={12} aria-hidden="true" /> {record.status}</span>
          </div>

          <div className="salary-slip-body">
            <div className="salary-slip-block">
              <h3>{T('Earnings')}</h3>
              <table>
                <tbody>
                  {record.slip.earnings.map((line) => <tr key={line.head}>
                    <th scope="row">{line.head}</th>
                    <td>{formatRupees(line.amount)}</td>
                  </tr>)}
                </tbody>
                <tfoot><tr><th scope="row">{T('Gross')}</th><td>{formatRupees(grossOf(record.slip))}</td></tr></tfoot>
              </table>
            </div>

            <div className="salary-slip-block">
              <h3>{T('Deductions')}</h3>
              <table>
                <tbody>
                  {record.slip.deductionLines.map((line) => <tr key={line.head}>
                    <th scope="row">{line.head}</th>
                    <td>{formatRupees(line.amount)}</td>
                  </tr>)}
                </tbody>
                <tfoot><tr><th scope="row">{T('Total')}</th><td>{formatRupees(deductionsOf(record.slip))}</td></tr></tfoot>
              </table>
            </div>
          </div>

          <div className="salary-slip-net">
            <span>{T('Net Pay')}</span>
            <b>{formatRupees(record.slip.netPay)}</b>
          </div>

          <button type="button" className="salary-download" onClick={() => downloadSalarySlip(documentFor(record))}>
            <Download size={16} aria-hidden="true" /> {T('Download PDF')}
            <small>{record.monthLabel}</small>
          </button>
        </article>) : <div className="salary-empty">
          <Wallet size={26} aria-hidden="true" />
          <b>{T('No salary slip is on record')}</b>
          <span>{T('Payroll has not published a slip for this Employee ID yet. Nothing is generated or guessed here.')}</span>
        </div>}
      </div>

      <footer>
        <span>{months.length ? `${months.length} ${T('slips')} · ${T('last {count} months', { count: SALARY_SLIP_MONTHS })}` : T('No records available')}</span>
        <button type="button" disabled={selection === ALL_MONTHS || !months.length} onClick={() => setSelection(ALL_MONTHS)}><FileText size={16} /> {T('Show all months')}</button>
      </footer>
    </div>
  </div>;
}
