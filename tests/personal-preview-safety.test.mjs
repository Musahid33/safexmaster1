import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Structural regression checks only: these do not prove server-side authorization.
test('personal design preview cannot enable private records in production', async () => {
  const passport = await readFile(new URL('../app/components/EmployeePassport.tsx', import.meta.url), 'utf8');
  const preview = await readFile(new URL('../app/passport-preview/page.tsx', import.meta.url), 'utf8');
  assert.match(preview, /process\.env\.NODE_ENV !== 'development'[\s\S]*?notFound\(\)/);
  assert.match(passport, /const isDesignPreview = process\.env\.NODE_ENV === 'development'/);
  assert.match(passport, /useState\(isDesignPreview && previewPersonal\)/);
  assert.match(passport, /if \(CATEGORY\[category\]\.locked && !\(isDesignPreview && personalVerified\)\) return/);
  assert.match(passport, /process\.env\.NODE_ENV !== 'development' \|\| !previewLogin/);
});
