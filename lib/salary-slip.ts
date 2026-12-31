/**
 * Salary slip: data contract, month selection and a dependency-free PDF writer.
 *
 * Why the PDF is written by hand instead of pulling in jsPDF: it is ~30 MB unpacked and
 * ~350 KB in the bundle just to draw a one-page table. A payslip is a fixed layout of
 * text, hairlines and two filled rectangles, so a small writer keeps the app fast and
 * keeps the Vercel deploy at zero configuration.
 *
 * The writer uses the built-in Helvetica Type1 fonts, which cover Latin-1 only. That is why
 * every string is passed through a WinAnsi sanitiser: a Devanagari name cannot be drawn
 * with these fonts, so it is replaced rather than printed as garbage. When the database is
 * connected, either embed a Unicode font here or let the server render the PDF.
 */

export type SalarySlipLine = { head: string; amount: number };

export type SalarySlip = {
  daysWorked: number;
  /** Earning heads as the payroll system names them; these are data, not UI copy. */
  earnings: SalarySlipLine[];
  deductionLines: SalarySlipLine[];
  netPay: number;
  /** Printed on the slip when the amount has been credited. */
  paidOn?: string;
};

/** One month's slip, ready to render and to download. */
export type SalarySlipRecord = {
  /** "2026-11" — stable identity of the month, used as the select value. */
  monthKey: string;
  /** "November 2026" — the label printed on the slip. */
  monthLabel: string;
  sortKey: number;
  status: string;
  slip: SalarySlip;
};

/** How many months the slip list and the month selector may cover. */
export const SALARY_SLIP_MONTHS = 6;

type SlipSource = {
  date: string;
  isoDate?: string;
  title: string;
  status: string;
  slip?: SalarySlip;
};

export function sumLines(lines: readonly SalarySlipLine[]): number {
  return lines.reduce((total, line) => total + (Number.isFinite(line.amount) ? line.amount : 0), 0);
}

export function grossOf(slip: SalarySlip): number {
  return sumLines(slip.earnings);
}

export function deductionsOf(slip: SalarySlip): number {
  return sumLines(slip.deductionLines);
}

/**
 * The slips that can actually be opened and downloaded, newest first, one per month and
 * never more than the last six. A row without a structured `slip` is skipped on purpose:
 * printing an amount guessed out of a sentence would put a wrong figure on a pay document.
 */
export function collectSalaries(
  rows: readonly SlipSource[],
  limit = SALARY_SLIP_MONTHS
): SalarySlipRecord[] {
  const seen = new Set<string>();
  const records: SalarySlipRecord[] = [];
  const sorted = [...rows].sort((a, b) => (Date.parse(b.isoDate ?? b.date) || 0) - (Date.parse(a.isoDate ?? a.date) || 0));
  for (const row of sorted) {
    if (!row.slip) continue;
    const monthKey = row.isoDate?.slice(0, 7) || row.title;
    if (seen.has(monthKey)) continue;
    seen.add(monthKey);
    records.push({
      monthKey,
      monthLabel: row.title || row.date,
      sortKey: Date.parse(row.isoDate ?? row.date) || 0,
      status: row.status,
      slip: row.slip
    });
  }
  return records.slice(0, limit);
}

export function formatRupees(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 0
  }).format(Number.isFinite(amount) ? amount : 0);
}

/* ------------------------------------------------------------------ PDF writer */

export type SalarySlipDocument = {
  companyName: string;
  siteName: string;
  employeeName: string;
  employeeNo: string;
  designation: string;
  department: string;
  monthLabel: string;
  status: string;
  paidOn?: string;
  slip: SalarySlip;
};

/**
 * PDF labels are English on purpose: the built-in Helvetica fonts cannot draw Devanagari,
 * Odia, Bengali, Punjabi or Marathi, and a payslip is a statutory document that most
 * payroll systems issue in English anyway. The on-screen slip IS translated; only this
 * file is not. Swap in an embedded Unicode font when the server can render the PDF.
 */
const PDF_LABEL = {
  title: 'SALARY SLIP',
  employee: 'Employee',
  employeeNo: 'Employee ID',
  designation: 'Designation',
  department: 'Department',
  days: 'Days worked',
  paidOn: 'Paid on',
  earnings: 'EARNINGS',
  deductions: 'DEDUCTIONS',
  head: 'Head',
  amount: 'Amount (Rs.)',
  total: 'Total',
  net: 'NET PAY',
  note: 'Computer generated salary slip. No signature required.',
  status: 'Status'
} as const;

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 44;
const RIGHT = PAGE_WIDTH - MARGIN;

/** Helvetica advance widths, in 1/1000 em, for the characters a payslip can contain. */
function charWidth(code: number, bold: boolean): number {
  if (code === 32) return 278;
  if (code >= 48 && code <= 57) return 556;
  if (code === 44 || code === 46 || code === 58 || code === 59) return 278;
  if (code === 45) return 333;
  if (code === 37) return 889;
  if (code === 40 || code === 41) return 333;
  if (code === 47) return 278;
  if (code >= 65 && code <= 90) return bold ? 722 : 667;
  if (code >= 97 && code <= 122) return bold ? 611 : 556;
  return bold ? 611 : 556;
}

function textWidth(text: string, size: number, bold: boolean): number {
  let total = 0;
  for (let index = 0; index < text.length; index += 1) total += charWidth(text.charCodeAt(index), bold);
  return (total / 1000) * size;
}

/**
 * Type1 WinAnsi: keep printable ASCII, fold the punctuation a payslip actually uses, and
 * drop anything else. Dropping is deliberate — a replacement glyph box is worse than a
 * blank line on a pay document.
 */
const FOLD: Record<string, string> = {
  '₹': 'Rs.', '–': '-', '—': '-', '’': "'", '‘': "'", '“': '"', '”': '"',
  '·': '-', '•': '-', '…': '...', '→': '->', '\u00a0': ' ', '\t': ' '
};

export function pdfSafe(value: string): string {
  let out = '';
  for (const char of String(value ?? '')) {
    const folded = FOLD[char];
    if (folded !== undefined) { out += folded; continue; }
    const code = char.charCodeAt(0);
    if (code >= 32 && code <= 126) out += char;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function escapePdf(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

type Ink = { color: string; bold?: boolean; size?: number };

/** Minimal top-down canvas over a PDF content stream. */
class PdfCanvas {
  private ops: string[] = [];

  text(x: number, yFromTop: number, value: string, ink: Ink): this {
    const text = pdfSafe(value);
    if (!text) return this;
    const size = ink.size ?? 10;
    const { r, g, b } = rgb(ink.color);
    this.ops.push(`BT /${ink.bold ? 'F2' : 'F1'} ${num(size)} Tf ${num(r)} ${num(g)} ${num(b)} rg ${num(x)} ${num(PAGE_HEIGHT - yFromTop)} Td (${escapePdf(text)}) Tj ET`);
    return this;
  }

  textRight(xRight: number, yFromTop: number, value: string, ink: Ink): this {
    const text = pdfSafe(value);
    if (!text) return this;
    return this.text(xRight - textWidth(text, ink.size ?? 10, Boolean(ink.bold)), yFromTop, text, ink);
  }

  textCenter(xCenter: number, yFromTop: number, value: string, ink: Ink): this {
    const text = pdfSafe(value);
    if (!text) return this;
    return this.text(xCenter - textWidth(text, ink.size ?? 10, Boolean(ink.bold)) / 2, yFromTop, text, ink);
  }

  rect(x: number, yFromTop: number, width: number, height: number, color: string): this {
    const { r, g, b } = rgb(color);
    this.ops.push(`q ${num(r)} ${num(g)} ${num(b)} rg ${num(x)} ${num(PAGE_HEIGHT - yFromTop - height)} ${num(width)} ${num(height)} re f Q`);
    return this;
  }

  rule(x1: number, yFromTop: number, x2: number, color: string, thickness = 0.6): this {
    const { r, g, b } = rgb(color);
    this.ops.push(`q ${num(r)} ${num(g)} ${num(b)} RG ${num(thickness)} w ${num(x1)} ${num(PAGE_HEIGHT - yFromTop)} m ${num(x2)} ${num(PAGE_HEIGHT - yFromTop)} l S Q`);
    return this;
  }

  content(): string {
    return this.ops.join('\n');
  }
}

function num(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, '');
}

function rgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255
  };
}

function moneyValue(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(safe);
}

/** Assemble the final document. Every string is ASCII by now, so length == byte length. */
function assemble(content: string): Blob {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Producer (Safex Safety) /Creator (Safex Safety) >>'
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });
}

/** Build the payslip PDF. Returns a Blob the browser can download directly. */
export function salarySlipPdf(document: SalarySlipDocument): Blob {
  const canvas = new PdfCanvas();
  const { slip } = document;

  // Header band.
  canvas.rect(0, 0, PAGE_WIDTH, 104, '#0f2540');
  canvas.rect(0, 101, PAGE_WIDTH, 3, '#0d5cbb');
  canvas.text(MARGIN, 40, document.companyName, { color: '#ffffff', bold: true, size: 16 });
  canvas.text(MARGIN, 58, document.siteName, { color: '#aebed2', size: 9 });
  canvas.textRight(RIGHT, 38, PDF_LABEL.title, { color: '#9fc2ea', bold: true, size: 10 });
  canvas.textRight(RIGHT, 60, document.monthLabel, { color: '#ffffff', bold: true, size: 16 });

  // Employee meta: three columns so it never wraps on a phone-sized PDF viewer.
  const columns = [MARGIN, MARGIN + 172, MARGIN + 344];
  const meta: [string, string][] = [
    [PDF_LABEL.employee, document.employeeName],
    [PDF_LABEL.employeeNo, document.employeeNo],
    [PDF_LABEL.designation, document.designation],
    [PDF_LABEL.department, document.department],
    [PDF_LABEL.days, String(slip.daysWorked)],
    [PDF_LABEL.paidOn, document.paidOn || '-']
  ];
  meta.forEach(([label, value], index) => {
    const column = index % 3;
    const row = Math.floor(index / 3);
    const y = 132 + row * 34;
    canvas.text(columns[column], y, label.toUpperCase(), { color: '#93a7bd', bold: true, size: 7.5 });
    canvas.text(columns[column], y + 16, value, { color: '#16233b', bold: true, size: 10.5 });
  });

  let cursor = 198;

  /** Head / Amount block with a shaded total row. */
  function table(title: string, lines: SalarySlipLine[], total: number): void {
    cursor += 8;
    canvas.text(MARGIN, cursor, title, { color: '#0d5cbb', bold: true, size: 9.5 });
    cursor += 8;
    canvas.rule(MARGIN, cursor, RIGHT, '#dfe7f1', 0.7);
    cursor += 12;
    canvas.text(MARGIN, cursor, PDF_LABEL.head, { color: '#7a8ca1', size: 8 });
    canvas.textRight(RIGHT, cursor, PDF_LABEL.amount, { color: '#7a8ca1', size: 8 });
    cursor += 6;

    lines.forEach((line, index) => {
      if (index % 2 === 1) canvas.rect(MARGIN - 4, cursor - 3, RIGHT - MARGIN + 8, 18, '#f6f9fc');
      cursor += 13;
      canvas.text(MARGIN, cursor, line.head, { color: '#33415c', size: 10 });
      canvas.textRight(RIGHT, cursor, moneyValue(line.amount), { color: '#16233b', size: 10 });
      cursor += 5;
      canvas.rule(MARGIN, cursor, RIGHT, '#eef2f7', 0.5);
    });

    cursor += 4;
    canvas.rect(MARGIN - 4, cursor - 11, RIGHT - MARGIN + 8, 20, '#eef3f9');
    canvas.text(MARGIN, cursor + 3, PDF_LABEL.total, { color: '#33415c', bold: true, size: 10 });
    canvas.textRight(RIGHT, cursor + 3, moneyValue(total), { color: '#16233b', bold: true, size: 10 });
    cursor += 24;
  }

  table(PDF_LABEL.earnings, slip.earnings, grossOf(slip));
  table(PDF_LABEL.deductions, slip.deductionLines, deductionsOf(slip));

  // Net pay band — the number the worker actually opens the slip for.
  cursor += 10;
  canvas.rect(MARGIN, cursor, RIGHT - MARGIN, 48, '#0d5cbb');
  canvas.text(MARGIN + 16, cursor + 20, PDF_LABEL.net, { color: '#cfe2fb', bold: true, size: 9.5 });
  canvas.text(MARGIN + 16, cursor + 37, `Rs. ${moneyValue(slip.netPay)}`, { color: '#ffffff', bold: true, size: 17 });
  canvas.textRight(RIGHT - 16, cursor + 30, `${PDF_LABEL.status}: ${document.status}`, { color: '#dce9f8', size: 9 });
  cursor += 48;

  canvas.textCenter(PAGE_WIDTH / 2, PAGE_HEIGHT - 54, PDF_LABEL.note, { color: '#8a9bb0', size: 8 });
  canvas.textCenter(PAGE_WIDTH / 2, PAGE_HEIGHT - 40, `${document.employeeNo} · ${document.monthLabel}`, { color: '#b3c1d1', size: 7.5 });

  return assemble(canvas.content());
}

/** Safe, human file name: "Ramesh_Kumar_Nov_26.pdf". */
export function salarySlipFileName(document: Pick<SalarySlipDocument, 'employeeNo' | 'monthLabel'> & { employeeName?: string }): string {
  const clean = (value: string) => pdfSafe(value).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  // Keep the legacy ID-based name for old callers that do not yet provide an employee name.
  if (!document.employeeName) return [clean(document.employeeNo) || 'Employee', 'Salary_Slip', clean(document.monthLabel)].filter(Boolean).join('_') + '.pdf';
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const parts = document.monthLabel.trim().split(/\s+/);
  const monthIndex = months.findIndex(month => month.toLowerCase() === parts[0]?.toLowerCase());
  const shortMonth = monthIndex >= 0 ? months[monthIndex].slice(0, 3) : clean(parts[0] ?? '');
  const year = parts.find(part => /^\d{4}$/.test(part));
  const shortYear = year ? year.slice(-2) : '';
  return [clean(document.employeeName) || clean(document.employeeNo) || 'Employee', shortMonth, shortYear].filter(Boolean).join('_') + '.pdf';
}

/** Trigger the browser download. Works on Android Chrome and iOS Safari 13+. */
export function downloadSalarySlip(document: SalarySlipDocument): void {
  const url = URL.createObjectURL(salarySlipPdf(document));
  const link = window.document.createElement('a');
  link.href = url;
  link.download = salarySlipFileName(document);
  link.rel = 'noopener';
  window.document.body.append(link);
  link.click();
  link.remove();
  // Revoking too early cancels the download in Safari; give it a moment.
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
