import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEmployeeUpdateCsv } from '../lib/employee-bulk-update.ts';
test('Excel CSV template is parsed with quotes and BOM', () => {
  assert.deepEqual(parseEmployeeUpdateCsv('\ufeffemployee_code,name\r\nE-01,"Doe, Jane"\r\nE-02,"A ""B"""\r\n'), [{ code:'E-01', name:'Doe, Jane' }, { code:'E-02', name:'A "B"' }]);
});
test('reject malformed CSV and mismatched templates', () => {
  for (const input of ['name,code\nx,y', 'employee_code,name\nx,"bad', 'employee_code,name\nx,y,z', 'employee_code,name\nx,"a"b']) assert.throws(() => parseEmployeeUpdateCsv(input));
});
