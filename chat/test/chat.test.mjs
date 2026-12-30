// Claude API тут підмінено: тести нічого не надсилають і не коштують.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanMessages, createServer, limiter, loadConfig } from '../server.mjs';

const ORIGIN = 'https://lair.ua';
const file = join(mkdtempSync(join(tmpdir(), 'chat-')), 'context.txt');
writeFileSync(file, 'ДОВІДНИК: Lito AIR-L12ILI 20210 грн');
const servers = [];
after(() => servers.forEach((s) => s.close()));

const fake = (parts, { stop = 'end_turn', fail = false } = {}) => {
  const calls = [];
  return { calls, beta: { messages: { stream(params) {
    calls.push(params);
    let cb;
    return { on(_, f) { cb = f; return this; }, async finalMessage() { for (const p of parts) cb(p); if (fail) throw new Error('boom'); return { stop_reason: stop }; } };
  } } } };
};
async function start(client, env = {}) {
  const s = createServer({ ...loadConfig({ CONTEXT_FILE: file, ...env }) }, client);
  servers.push(s);
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}/api/chat`;
  const ask = (body, headers = {}) => fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { base, ask };
}
const events = async (r) => (await r.text()).trim().split('\n\n').map((x) => JSON.parse(x.replace(/^data: /, '')));
const hi = { messages: [{ role: 'user', content: 'Скільки коштує Lito 12?' }] };

test('відповідь іде потоком, довідник у системному промпті, довгі тире прибрано', async () => {
  const c = fake(['20 210 ', 'грн \u2014 ціна']);
  const { ask } = await start(c);
  const r = await ask(hi);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
  const ev = await events(r);
  assert.equal(ev.map((e) => e.text || '').join(''), '20 210 грн - ціна');
  assert.deepEqual(ev.at(-1), { done: true });
  const p = c.calls[0];
  assert.match(p.system[0].text, /ДОВІДНИК: Lito/);
  assert.deepEqual(p.system[0].cache_control, { type: 'ephemeral' });
  assert.equal(p.model, 'claude-opus-5-6');
  assert.equal(p.thinking, undefined);
});
test('чужий сайт, без Origin, поганий тип і JSON відхиляються', async () => {
  const c = fake(['x']);
  const { ask, base } = await start(c);
  assert.equal((await ask(hi, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(base, { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await ask(hi, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await ask('{')).status, 400);
  assert.equal((await ask({ messages: [{ role: 'system', content: 'x' }] })).status, 400);
  assert.equal((await ask({ messages: [{ role: 'user', content: 'я'.repeat(40000) }] })).status, 413);
  assert.equal(c.calls.length, 0);
});
test('ліміт на IP і на добу', async () => {
  const { ask } = await start(fake(['x']), { RATE_MAX: '2' });
  for (const s of [200, 200, 429]) assert.equal((await ask(hi, { 'X-Real-IP': '1.1.1.1' })).status, s);
  assert.equal((await ask(hi, { 'X-Real-IP': '2.2.2.2' })).status, 200);
  let t = Date.parse('2026-01-01T10:00:00Z');
  const allow = limiter({ rateMax: 10, dailyMax: 2 }, () => t);
  assert.deepEqual([allow('a'), allow('b'), allow('c')], [true, true, false]);
  t += 86400_000;
  assert.equal(allow('c'), true);
});
test('одна IP не вичерпує добовий ліміт усіх', () => {
  let t = Date.parse('2026-01-01T10:00:00Z');
  const allow = limiter({ rateMax: 10, dailyMax: 100, ipDailyMax: 2 }, () => t);
  const next = (ip) => { t += 11 * 60_000; return allow(ip); };
  assert.deepEqual([next('a'), next('a'), next('a'), next('b')], [true, true, false, true]);
});
test('збій API і відмова моделі', async () => {
  const a = await start(fake(['Поч'], { fail: true }));
  assert.deepEqual(await events(await a.ask(hi)), [{ text: 'Поч' }, { error: 'upstream' }]);
  const b = await start(fake([], { stop: 'refusal' }));
  assert.match((await events(await b.ask(hi)))[0].text, /не можу відповісти/);
});
test('без ключа 503, health показує стан', async () => {
  const { ask, base } = await start(null);
  assert.equal((await ask(hi)).status, 503);
  assert.deepEqual(await (await fetch(`${base}/health`)).json(), { ok: true, configured: false, context: true });
});
test('історія: обрізання, злиття однакових ролей, останнє від відвідувача', () => {
  const u = (content) => ({ role: 'user', content }), a = (content) => ({ role: 'assistant', content });
  assert.deepEqual(cleanMessages([a('x'), u('1'), u('2'), a('3'), u('4')]), [u('1\n2'), a('3'), u('4')]);
  assert.equal(cleanMessages([u('1'), a('2')]), null);
  assert.equal(cleanMessages([u(' ')]), null);
  assert.equal(cleanMessages([u('я'.repeat(2000))])[0].content.length, 800);
});
test('у коді немає ключів', () => assert.doesNotMatch(readFileSync(new URL('../server.mjs', import.meta.url), 'utf8'), /sk-ant-/));
