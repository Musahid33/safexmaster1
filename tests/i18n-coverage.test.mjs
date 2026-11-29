import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const LANGS = ['hi', 'or', 'bn', 'pa', 'mr'];

/**
 * Translation coverage guard.
 *
 * The app ships six languages. A string that only exists in English silently stays English
 * when a worker switches to Hindi — the screen looks broken and nothing catches it. These
 * tests read the dictionaries as source text (the same way the other suites do) and fail
 * when a key used through `T('…')` has no translation in any other language.
 */

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else if (path.endsWith('.tsx')) out.push(path);
  }
  return out;
}

/** Keys of every `'Phrase': { hi: …, … }` entry in the dictionary modules. */
function dictionaryKeys(source) {
  const keys = new Set();
  for (const match of source.matchAll(/'((?:[^'\\]|\\.)+)':\s*\{[^{}]*hi\s*:/g)) {
    keys.add(match[1].replace(/\\'/g, "'"));
  }
  return keys;
}

/** Shorthand core keys: `en: { home:'Home', report:'Report', … }`. */
function coreKeys(source) {
  const keys = new Set();
  const block = source.match(/\ben:\s*\{([\s\S]*?)\}\s*,\s*\n\s*hi:/);
  if (!block) return keys;
  for (const match of block[1].matchAll(/(?:^|,)\s*([A-Za-z_]\w*)\s*:/g)) keys.add(match[1]);
  return keys;
}

/** Every literal key passed to `T('…')` in the components, with the files that use it. */
async function usedKeys() {
  const keys = new Map();
  for (const file of await walk(join(root, 'app'))) {
    const source = await readFile(file, 'utf8');
    for (const match of source.matchAll(/\bT\('((?:[^'\\]|\\.)+)'/g)) {
      const key = match[1].replace(/\\'/g, "'");
      if (!keys.has(key)) keys.set(key, new Set());
      keys.get(key).add(file.split('/').pop());
    }
  }
  return keys;
}

test('every T() string has a translation in all five non-English languages', async () => {
  const translated = new Set();
  for (const name of ['i18n', 'i18n-extended', 'i18n-domain', 'i18n-ui']) {
    const source = await readFile(join(root, 'lib', `${name}.ts`), 'utf8');
    for (const key of dictionaryKeys(source)) translated.add(key);
    if (name === 'i18n') for (const key of coreKeys(source)) translated.add(key);
  }

  const missing = [];
  for (const [key, files] of await usedKeys()) {
    if (!translated.has(key)) missing.push(`${key}  [${[...files].join(', ')}]`);
  }
  assert.deepEqual(missing, [], `untranslated strings (${missing.length}):\n${missing.join('\n')}`);
});

test('no English sentence is hard-coded as JSX text', async () => {
  // <b>No reports yet</b> bypasses T() entirely and can never be translated.
  // Brand and product names are the only exceptions.
  const ALLOWED = new Set(['Safex', 'Safex.us.cc', 'SafetyOS']);
  const offenders = [];
  for (const file of await walk(join(root, 'app'))) {
    const source = await readFile(file, 'utf8');
    for (const match of source.matchAll(/>([A-Z][A-Za-z][A-Za-z ,'&/\-.]{5,80})</g)) {
      const text = match[1].trim();
      if (!text || ALLOWED.has(text) || text.includes('http')) continue;
      const line = source.slice(0, match.index).split('\n').length;
      offenders.push(`${file.split('/').pop()}:${line}  ${text}`);
    }
  }
  assert.deepEqual(offenders, [], `hard-coded English (${offenders.length}):\n${offenders.join('\n')}`);
});

test('the same {@placeholder} names appear in every translation of a string', async () => {
  for (const name of ['i18n', 'i18n-extended', 'i18n-domain', 'i18n-ui']) {
    const source = await readFile(join(root, 'lib', `${name}.ts`), 'utf8');
    for (const match of source.matchAll(/'((?:[^'\\]|\\.)+)':\s*\{([^{}]*)\}/g)) {
      const key = match[1].replace(/\\'/g, "'");
      const expected = [...key.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
      if (!expected) continue;
      for (const language of LANGS) {
        const entry = match[2].match(new RegExp(`\\b${language}:\\s*'((?:[^'\\\\]|\\\\.)*)'`));
        if (!entry) continue;
        const actual = [...entry[1].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
        assert.equal(actual, expected,
          `${name}.ts · ${language} · "${key}" uses {${actual}} but the key has {${expected}}`);
      }
    }
  }
});
