import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('шрифти не вставлені в CSS: data: блокує CSP у nginx', () => {
  const dir = new URL('../dist/_astro/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.css'))) {
    assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /url\(["']?data:(font|application)/, f);
  }
});
