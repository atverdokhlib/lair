import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { legacyPages } from '../src/data/legacy.mjs';

test('старі адреси WordPress однакові в nginx і на сайті', () => {
  const conf = readFileSync(new URL('../deploy/nginx/lair.conf', import.meta.url), 'utf8');
  const inNginx = Object.fromEntries([...conf.matchAll(/^    (\d+) (\/\S*);$/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(inNginx, Object.fromEntries(Object.entries(legacyPages)));
});
