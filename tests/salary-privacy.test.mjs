import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PASSPORT = join(root, 'app', 'components', 'EmployeePassport.tsx');
const SALARY_DIALOG = join(root, 'app', 'components', 'SalarySlipDialog.tsx');
const PREVIEW = join(root, 'app', 'passport-preview', 'PassportPreviewClient.tsx');

/**
 * Salary Slip privacy guard.
 *
 * A payslip is the most sensitive thing in the passport: it carries a worker's pay, and
 * next to it a name and an employee number. It must never be reachable without the PIN,
 * never show a figure on the public card, and never be resolvable from the passport URL.
 *
 * These tests read the component source on purpose. The rules are about which code paths
 * exist at all, and a render test cannot prove the absence of a path it never takes.
 */

async function source(path) {
  return readFile(path, 'utf8');
}

test('the Salary Slip card is configured as locked, like the other private cards', async () => {
  const passport = await source(PASSPORT);
  const config = passport.slice(passport.indexOf('salarySlip: {'), passport.indexOf('};', passport.indexOf('salarySlip: {')));
  assert.match(config, /\blocked:\s*true\b/, 'salarySlip must carry locked: true');
  assert.match(config, /label:\s*'Salary Slip'/);
});

test('a locked card routes through the PIN gate, never straight to the table', async () => {
  const passport = await source(PASSPORT);
  // The card render switches on `config.locked`: locked -> requestPrivateSection, else openHistory.
  assert.match(
    passport,
    /config\.locked\s*\?\s*<button[^>]*onClick=\{\(\)\s*=>\s*requestPrivateSection\(category\)\}/s,
    'a locked card must open the PIN gate, not the records table'
  );
  // A locked card may not read its own rows: that is what would leak a count onto the card.
  assert.match(passport, /const rows = config\.locked \? undefined : history\[category\];/);
});

test('the salary screen is only opened after the PIN succeeds', async () => {
  const passport = await source(PASSPORT);
  // setPin() and enterPin() are the only two success paths; both must call openHistory(),
  // and openHistory is what turns the salary card into the salary screen.
  assert.match(passport, /function openHistory\(category: Category\)[\s\S]*?if \(category === 'salarySlip'\) \{ setSalaryOpen\(true\); return; \}/);
  const successCalls = passport.match(/setUnlock\(null\);\s*\n\s*(?:setToast\([^)]*\);\s*\n\s*)?openHistory\(category\);/g) ?? [];
  assert.equal(successCalls.length, 2, 'setPin and enterPin must each call openHistory(category) after success');
  // Nothing else in the file may flip salaryOpen to true.
  const flips = [...passport.matchAll(/setSalaryOpen\((\w+)\)/g)].map((match) => match[1]);
  assert.deepEqual(flips.sort(), ['false', 'false', 'true']);
});

test('every re-open of the salary card asks for the PIN again', async () => {
  const passport = await source(PASSPORT);
  // There is no "unlocked for this session" state: closing the screen must reset to the gate.
  assert.doesNotMatch(passport, /unlockedThisSession|salaryUnlocked|rememberUnlock|pinSession/i);
  // requestPrivateSection always rebuilds the gate from scratch (pin/confirm empty).
  assert.match(
    passport,
    /function requestPrivateSection\(category: Category\) \{[\s\S]*?setUnlock\(\{ category, stage: exists \? 'enter' : 'set', pin: '', confirm: '', busy: false, error: null \}\);/
  );
});

test('the salary screen itself renders nothing without rows passed in', async () => {
  const dialog = await source(SALARY_DIALOG);
  // The dialog has no data source of its own: it can only show what the passport hands it,
  // and the passport only hands it over after the PIN. No imports of the demo fixture here.
  assert.doesNotMatch(dialog, /demo-fixture|DEMO_PASSPORT_HISTORY|localStorage/);
  // An empty list must fall back to the honest empty state, not to an invented slip.
  assert.match(dialog, /No salary slip is on record/);
  assert.match(dialog, /Nothing is generated or guessed here\./);
});

test('the roster of demo salaries is never fetched from the passport route', async () => {
  const preview = await source(PREVIEW);
  // The preview page is gated to development mode; in production it 404s before this runs.
  const page = await readFile(join(root, 'app', 'passport-preview', 'page.tsx'), 'utf8');
  assert.match(page, /process\.env\.NODE_ENV !== 'development'[\s\S]*?notFound\(\)/);
  assert.match(preview, /history=\{DEMO_HISTORY\}/);
});
