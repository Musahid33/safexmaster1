/** Parse a small Excel-compatible CSV template. No spreadsheet formulas are evaluated. */
export function parseEmployeeUpdateCsv(text: string): { code: string; name: string }[] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false, closed = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else field += c;
    } else if (c === '"' && !field && !closed) quoted = true;
    else if (c === ',' || c === '\n' || c === '\r') {
      row.push(field); field = ''; closed = false;
      if (c !== ',') { rows.push(row); row = []; if (c === '\r' && text[i + 1] === '\n') i++; }
    } else {
      if (closed || c === '"') throw new Error('Invalid CSV quoting.');
      field += c;
    }
  }
  if (quoted) throw new Error('Unclosed quoted CSV field.');
  if (field || row.length) { row.push(field); rows.push(row); }
  const populated = rows.filter(r => r.some(v => v.trim()));
  if (!populated.length || populated[0].length !== 2 || populated[0][0].trim().toLowerCase() !== 'employee_code' || populated[0][1].trim().toLowerCase() !== 'name') throw new Error('Use the template headers: employee_code,name.');
  return populated.slice(1).map(r => {
    if (r.length !== 2) throw new Error('Each row must contain exactly two columns.');
    return { code: r[0].trim(), name: r[1].trim() };
  });
}
