import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Тести працюють на демо-каталозі з fixtures, тому не залежать від поточних товарів сайту
import { categories } from './fixtures/categories.mjs';
import { applyChanges, listProducts, nextCode, toJson, FILES, ValidationError } from '../lib/catalog.mjs';
import { hashPassword, verifyPassword, parseUsers, createAuth } from '../lib/auth.mjs';
import { createStore } from '../lib/store.mjs';
import { createServer, loadConfig, decodeImage } from '../server.mjs';
import { parseArticle, serializeArticle, cleanArticle, cleanBanners } from '../lib/content.mjs';
import { createOrders, parseOrderFiles } from '../lib/orders.mjs';

const fixtures = new URL('./fixtures/', import.meta.url);
const fixture = (p) => new URL(p.split('/').at(-1), fixtures);
const rawFiles = Object.fromEntries(Object.entries(FILES).map(([k, p]) => [k, readFileSync(fixture(p), 'utf8')]));
const fresh = () => ({ catalog: JSON.parse(rawFiles.catalog), localItems: JSON.parse(rawFiles.localItems), settings: JSON.parse(rawFiles.settings) });

test('файли в репозиторії вже у форматі, який пише адмінка (мінімальні диффи)', () => {
  const d = fresh();
  assert.equal(toJson(d.catalog), rawFiles.catalog);
  assert.equal(toJson(d.localItems), rawFiles.localItems);
  assert.equal(toJson(d.settings), rawFiles.settings);
});

test('дані сайту лежать у форматі, який пише адмінка', () => {
  for (const p of Object.values(FILES)) {
    const raw = readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
    assert.equal(toJson(JSON.parse(raw)), raw, p);
  }
});

test('список товарів: усі з обох файлів, ціна в грн за курсом або фіксована', () => {
  const d = fresh();
  const list = listProducts(d, categories);
  const total = Object.values(d.catalog.categories).flatMap((c) => Object.values(c)).flat().length + d.localItems.items.length;
  assert.equal(list.length, total);
  assert.equal(new Set(list.map((p) => p.code)).size, total, 'коди унікальні');
  const ac = list.find((p) => !p.local && p.priceUsd > 0);
  assert.equal(ac.uah, Math.round(ac.priceUsd * d.settings.rate));
  const hp = list.find((p) => p.local && p.priceUah > 0);
  assert.equal(hp.uah, hp.priceUah);
});

test('курс, монтаж, ціна, залишок, приховування', () => {
  const d = fresh();
  const [a] = listProducts(d, categories).filter((p) => !p.local);
  const log = applyChanges(d, categories, {
    settings: { rate: 44.5, installPrice: 9000 },
    update: [{ code: a.code, set: { priceUsd: '600', stock: 3, hidden: true } }],
  });
  assert.equal(d.settings.rate, 44.5);
  assert.equal(d.settings.installPrice, 9000);
  const after = listProducts(d, categories).find((p) => p.code === a.code);
  assert.equal(after.priceUsd, 600);
  assert.equal(after.uah, Math.round(600 * 44.5));
  assert.equal(after.hidden, true);
  assert.ok(log.some((l) => l.includes('курс')));
  // показати знову: поле hidden зникає з файлу
  applyChanges(d, categories, { update: [{ code: a.code, set: { hidden: false } }] });
  const item = Object.values(d.catalog.categories).flatMap((c) => Object.values(c)).flat().find((m) => m.code === a.code);
  assert.equal('hidden' in item, false);
});

test('фіксована ціна в грн для товару каталогу і повернення до курсу', () => {
  const d = fresh();
  const [a] = listProducts(d, categories).filter((p) => !p.local && p.priceUsd > 0);
  applyChanges(d, categories, { update: [{ code: a.code, set: { priceUah: 30000 } }] });
  assert.equal(listProducts(d, categories).find((p) => p.code === a.code).uah, 30000);
  applyChanges(d, categories, { update: [{ code: a.code, set: { priceUah: 0 } }] });
  assert.equal(listProducts(d, categories).find((p) => p.code === a.code).uah, Math.round(a.priceUsd * d.settings.rate));
});

test('у локальному розділі не можна задати ціну в $', () => {
  const d = fresh();
  const hp = listProducts(d, categories).find((p) => p.local);
  assert.throws(() => applyChanges(d, categories, { update: [{ code: hp.code, set: { priceUsd: 100 } }] }), ValidationError);
});

test('додавання товару в серію і в локальний розділ, повтор не дублює', () => {
  const d = fresh();
  const code = nextCode(d, categories);
  assert.ok(code >= 700001);
  const changes = {
    add: [
      { code, set: { name: 'Модель TEST', category: 'kategoriia-a', series: 'seriia-1', priceUsd: 500, stock: 2, description: 'Розмір, мм: 25;', functions: 'Таймер: так;', image: '/img/site/no-photo.svg' } },
      { code: code + 1, set: { name: 'Локальний TEST', model: 'LOC-TEST', category: 'kategoriia-v', series: 'pro', priceUah: 150000, stock: 1 } },
    ],
  };
  applyChanges(d, categories, structuredClone(changes));
  applyChanges(d, categories, structuredClone(changes));
  const s1 = d.catalog.categories['kategoriia-a']['seriia-1'];
  assert.equal(s1.filter((m) => m.code === code).length, 1);
  const added = s1.find((m) => m.code === code);
  assert.equal(added.subcategory, 'Стандарт');
  const hp = d.localItems.items.find((m) => m.code === code + 1);
  assert.equal(hp.series, 'pro');
  assert.equal(hp.model, 'LOC-TEST');
  assert.equal(hp.priceUah, 150000);
  assert.equal(nextCode(d, categories), code + 2);
});

test('повна назва, модель, інструкція і постійна адреса товару', () => {
  const d = fresh();
  const list = d.catalog.categories['kategoriia-a']['seriia-1'];
  list[0].pdf = '/docs/manual.pdf';
  const code = nextCode(d, categories);
  applyChanges(d, categories, { add: [{ code, set: { name: 'Модель НОВА', category: 'kategoriia-a', series: 'seriia-1', title: 'Повна \u2014 назва', model: 'AB-1' } }] });
  const m = list.find((x) => x.code === code);
  assert.equal(m.title, 'Повна - назва');
  assert.equal(m.model, 'AB-1');
  assert.equal(m.pdf, '/docs/manual.pdf', 'інструкція серії');
  const slug = m.slug;
  assert.ok(slug);
  applyChanges(d, categories, { update: [{ code, set: { name: 'Інша назва', title: '', model: '' } }] });
  assert.equal(m.slug, slug, 'перейменування не змінює адресу');
  assert.equal('title' in m, false);
  assert.equal('model' in m, false);
  applyChanges(d, categories, { add: [{ code: code + 1, set: { name: 'Модель НОВА', category: 'kategoriia-a', series: 'seriia-1' } }] });
  assert.notEqual(list.find((x) => x.code === code + 1).slug, slug);
  assert.throws(() => applyChanges(d, categories, { update: [{ code, set: { pdf: '/docs/../x.pdf' } }] }), ValidationError);
});

test('видалення, перенесення в іншу серію, помилки введення', () => {
  const d = fresh();
  const s1 = d.catalog.categories['kategoriia-a']['seriia-1'];
  const first = s1[0];
  const second = s1[1];
  applyChanges(d, categories, { remove: [first.code], update: [{ code: second.code, set: { series: 'seriia-2' } }] });
  assert.equal(s1.some((m) => m.code === first.code), false);
  assert.ok(d.catalog.categories['kategoriia-a']['seriia-2'].some((m) => m.code === second.code));
  assert.throws(() => applyChanges(d, categories, { update: [{ code: second.code, set: { priceUsd: -1 } }] }), ValidationError);
  assert.throws(() => applyChanges(d, categories, { update: [{ code: second.code, set: { name: '  ' } }] }), ValidationError);
  assert.throws(() => applyChanges(d, categories, { update: [{ code: second.code, set: { image: '/img/../../etc/passwd.png' } }] }), ValidationError);
  assert.throws(() => applyChanges(d, categories, { update: [{ code: second.code, set: { series: 'nope' } }] }), ValidationError);
  assert.throws(() => applyChanges(d, categories, { update: [{ code: 1, set: { stock: 1 } }] }), ValidationError);
  assert.throws(() => applyChanges(d, categories, { settings: { rate: 0 } }), ValidationError);
});

test('паролі і сесії', () => {
  const hash = hashPassword('very-long-password');
  assert.ok(verifyPassword('very-long-password', hash));
  assert.equal(verifyPassword('wrong', hash), false);
  assert.equal(verifyPassword('x', 'garbage'), false);
  const users = parseUsers(`editor:${hash}, bad user:${hash},anna:${hashPassword('another-password-1')}`);
  assert.deepEqual([...users.keys()], ['editor', 'anna']);
  let now = 0;
  const auth = createAuth({ users, ttlMs: 1000, now: () => now });
  assert.equal(auth.login('editor', 'wrong', '1.1.1.1'), null);
  const t = auth.login('editor', 'very-long-password', '1.1.1.1');
  assert.equal(auth.session(t).user, 'editor');
  now = 2000;
  assert.equal(auth.session(t), null, 'сесія закінчилась');
  for (let i = 0; i < 10; i++) auth.login('editor', 'wrong', '2.2.2.2');
  assert.equal(auth.allowed('2.2.2.2'), false);
  assert.equal(auth.allowed('3.3.3.3'), true);
});

test('перебір паролів з багатьох IP не закриває вхід для своєї IP', () => {
  const users = parseUsers(`editor:${hashPassword('very-long-password')}`);
  let now = 0;
  const auth = createAuth({ users, now: () => now });
  assert.ok(auth.login('editor', 'very-long-password', '1.1.1.1'));
  for (let ip = 0; ip < 60; ip++) auth.login('editor', 'wrong', `10.0.0.${ip}`);
  assert.equal(auth.allowed('9.9.9.9'), false, 'загальний ліміт для нових IP');
  assert.equal(auth.allowed('1.1.1.1'), true, 'IP, з якої вже входили, пускає');
  for (let i = 0; i < 10; i++) auth.login('editor', 'wrong', '1.1.1.1');
  assert.equal(auth.allowed('1.1.1.1'), false, 'ліміт на свою IP лишається');
  now = 16 * 60_000;
  assert.equal(auth.allowed('9.9.9.9'), true, 'через 15 хв знову можна');
});

/** GitHub у пам'яті: репозиторій = мапа файлів + історія комітів зі знімками. */
function fakeGitHub(repos, { conflictOnce = false } = {}) {
  const commits = [];
  let conflict = conflictOnce;
  let clock = Date.parse('2026-12-18T10:00:00Z');
  const filesAt = (r, ref) => r.snap?.[ref] ?? r.files;
  return {
    done: commits,
    async head(repo) { return repos[repo].sha; },
    async read(repo, path, ref) { return filesAt(repos[repo], ref)[path] ?? null; },
    async list(repo, dir, ref) {
      const files = filesAt(repos[repo], ref);
      return Object.keys(files).filter((p) => p.startsWith(`${dir}/`) && !p.slice(dir.length + 1).includes('/'))
        .map((p) => ({ name: p.slice(dir.length + 1), path: p, type: 'file', sha: `${p}@${files[p].length}:${String(files[p]).slice(0, 40)}` }));
    },
    async commits(repo, branch, path) {
      return (repos[repo].log || []).filter((c) => c.paths.some((p) => p === path || p.startsWith(`${path}/`))).slice().reverse()
        .map((c) => ({ sha: c.sha, message: c.message, title: c.message.split('\n')[0], author: c.author?.name || 'dev', date: c.date }));
    },
    async commitInfo(repo, sha) {
      const c = repos[repo].log.find((x) => x.sha === sha);
      return { sha, title: c.message.split('\n')[0], author: c.author?.name || 'dev', date: c.date, parents: [c.parent], files: c.paths };
    },
    async commit(repo, branch, parent, files, message, author) {
      const r = repos[repo];
      if (conflict) { conflict = false; r.sha += 'x'; throw Object.assign(new Error('not fast forward'), { status: 422 }); }
      if (parent !== r.sha) throw Object.assign(new Error('not fast forward'), { status: 422 });
      r.snap ??= {};
      r.snap[parent] ??= { ...r.files };
      for (const f of files) {
        if (f.content === null) delete r.files[f.path];
        else r.files[f.path] = f.content;
      }
      const sha = createHash('sha1').update(`${parent}${message}${commits.length}`).digest('hex');
      r.sha = sha;
      r.snap[sha] = { ...r.files };
      clock += 60_000;
      (r.log ??= []).push({ sha, parent, message, author, paths: files.map((f) => f.path), date: new Date(clock).toISOString() });
      commits.push({ repo, message, author, paths: files.map((f) => f.path), contents: Object.fromEntries(files.map((f) => [f.path, f.content])) });
      return sha;
    },
  };
}
const ARTICLE = readFileSync(fixture('yak-obraty-tovar.md'), 'utf8');
const repoWith = () => ({ sha: 'a', files: {
  ...Object.fromEntries(Object.entries(FILES).map(([k, p]) => [p, rawFiles[k]])),
  'src/data/banners.json': '{\n "items": []\n}\n',
  'src/content/articles/yak-obraty-tovar.md': ARTICLE,
} });

test('збереження: коміт в обидва репозиторії, фото, повтор при зміні гілки, сигнал збірки', async () => {
  const repos = { 'o/main': repoWith(), 'o/tr': repoWith() };
  const gh = fakeGitHub(repos, { conflictOnce: true });
  const saved = [];
  const store = createStore({
    gh, categories, log: { warn() {} },
    targets: [{ repo: 'o/main', name: 'main' }, { repo: 'o/tr', name: 'tr' }],
    processImage: async (b) => Buffer.concat([Buffer.from('WEBP'), b]),
    onSaved: (t, sha) => saved.push([t.name, sha]),
  });
  const data = await store.load();
  const code = data.nextCode;
  const r = await store.save({
    settings: { rate: 45, installPrice: 8500 },
    add: [{ code, set: { name: 'CH-NEW', category: 'kategoriia-b', series: null, priceUsd: 900, stock: 1, image: 'upload:u1' } }],
  }, { u1: Buffer.from('img') }, 'editor');
  assert.deepEqual(r.results.map((x) => x.site), ['main', 'tr']);
  assert.ok(r.results.every((x) => x.sha && !x.error));
  assert.equal(gh.done.length, 2);
  assert.match(gh.done[0].message, /курс 42 → 45/);
  assert.match(gh.done[0].message, /Змінив: editor/);
  const img = gh.done[0].paths.find((p) => p.startsWith('public/img/p/a/'));
  assert.match(img, new RegExp(`^public/img/p/a/${code}-[0-9a-f]{10}\\.webp$`));
  for (const repo of Object.values(repos)) {
    assert.equal(JSON.parse(repo.files['src/data/settings.json']).rate, 45);
    const duct = JSON.parse(repo.files['src/data/catalog.json']).categories['kategoriia-b']._all;
    assert.equal(duct.find((m) => m.code === code).image, img.replace(/^public/, ''));
  }
  assert.deepEqual(saved.map((s) => s[0]), ['main', 'tr']);
  // Повторне збереження тих самих змін нічого не комітить
  const again = await store.save({ settings: { rate: 45, installPrice: 8500 } }, {}, 'editor');
  assert.ok(again.results.every((x) => x.unchanged));
  assert.equal(gh.done.length, 2);
});

test('сервер: вхід, захист від CSRF, дані, збереження', async () => {
  const users = parseUsers(`editor:${hashPassword('very-long-password')}`);
  const repos = { 'o/main': repoWith() };
  const store = createStore({ gh: fakeGitHub(repos), categories, targets: [{ repo: 'o/main', name: 'main' }], processImage: async (b) => b });
  const config = { ...loadConfig({ TARGETS: 'o/main', ORIGIN: 'https://shop.test' }), cookieSecure: false };
  const server = createServer(config, { store, auth: createAuth({ users }) });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://shop.test', ...headers }, body: JSON.stringify(body) });
  try {
    const page = await fetch(`${base}/admin/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
    assert.match(page.headers.get('x-robots-tag'), /noindex/);
    assert.equal((await fetch(`${base}/admin/api/data`)).status, 401);
    assert.equal((await post('/admin/api/login', { login: 'editor', password: 'nope' })).status, 401);
    assert.equal((await post('/admin/api/login', { login: 'editor', password: 'very-long-password' }, { Origin: 'https://evil.test' })).status, 403);
    const ok = await post('/admin/api/login', { login: 'editor', password: 'very-long-password' });
    assert.equal(ok.status, 200);
    const cookie = ok.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    const sid = cookie.split(';')[0];
    const data = await (await fetch(`${base}/admin/api/data`, { headers: { Cookie: sid } })).json();
    assert.ok(data.products.length >= 10);
    assert.equal(data.settings.rate, 42);
    // Без правильного Origin зміни не приймаються навіть із сесією
    assert.equal((await post('/admin/api/save', { changes: {} }, { Cookie: sid, Origin: 'https://evil.test' })).status, 403);
    const bad = await post('/admin/api/save', { changes: { settings: { rate: -5 } } }, { Cookie: sid });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /Курс/);
    const saved = await post('/admin/api/save', { changes: { settings: { rate: 47, installPrice: 8500 } } }, { Cookie: sid });
    assert.equal(saved.status, 200);
    assert.equal(JSON.parse(repos['o/main'].files['src/data/settings.json']).rate, 47);
    await post('/admin/api/logout', {}, { Cookie: sid });
    assert.equal((await fetch(`${base}/admin/api/data`, { headers: { Cookie: sid } })).status, 401);
  } finally {
    server.close();
  }
});

test('фото: лише зображення з data URL', () => {
  assert.equal(decodeImage(`data:image/png;base64,${Buffer.from('x').toString('base64')}`).toString(), 'x');
  assert.throws(() => decodeImage('data:text/html;base64,PGI+'), ValidationError);
  assert.throws(() => decodeImage('https://example.com/a.png'), ValidationError);
});

// ---------- вхід через Google ----------
import { createGoogleLogin, parseEmails } from '../lib/google.mjs';

const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
function fakeGoogle(claimsFor) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    const body = new URLSearchParams(opts.body);
    calls.push(Object.fromEntries(body));
    return { ok: true, json: async () => ({ id_token: jwt(claimsFor(body)) }) };
  };
  return { fetchImpl, calls };
}

test('Google: доступ лише зі списку, перевірка state, nonce, aud і PKCE', async () => {
  assert.deepEqual([...parseEmails(' Admin@Gmail.com, bad, b@x.ua ')], ['admin@gmail.com', 'b@x.ua']);
  let email = 'admin@gmail.com';
  let nonce;
  const f = fakeGoogle(() => ({ iss: 'https://accounts.google.com', aud: 'cid', nonce, exp: Date.now() / 1000 + 60, email, email_verified: true }));
  const g = createGoogleLogin({ clientId: 'cid', clientSecret: 'sec', redirectUri: 'https://shop.test/admin/auth/google/callback', emails: parseEmails('admin@gmail.com'), fetchImpl: f.fetchImpl });
  assert.equal(g.enabled, true);
  let s = g.start();
  const u = new URL(s.url);
  nonce = u.searchParams.get('nonce');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('client_id'), 'cid');
  assert.equal(await g.finish({ code: 'c1', state: s.state, cookieState: s.state }), 'admin@gmail.com');
  assert.ok(f.calls[0].code_verifier.length >= 43);
  // state одноразовий і має збігатися з cookie
  await assert.rejects(g.finish({ code: 'c1', state: s.state, cookieState: s.state }), { code: 'expired' });
  s = g.start(); nonce = new URL(s.url).searchParams.get('nonce');
  await assert.rejects(g.finish({ code: 'c', state: s.state, cookieState: 'other' }), { code: 'expired' });
  // чужий email
  s = g.start(); nonce = new URL(s.url).searchParams.get('nonce'); email = 'someone@gmail.com';
  await assert.rejects(g.finish({ code: 'c', state: s.state, cookieState: s.state }), { code: 'denied' });
  // токен з іншим nonce або для іншого клієнта
  s = g.start(); nonce = 'wrong'; email = 'admin@gmail.com';
  await assert.rejects(g.finish({ code: 'c', state: s.state, cookieState: s.state }), { code: 'google' });
  assert.equal(createGoogleLogin({ clientId: 'cid', clientSecret: '', emails: parseEmails('a@b.cc') }).enabled, false);
});

test('сервер: повний вхід через Google, сесія з ім\'ям без домену для комітів', async () => {
  let nonce;
  const f = fakeGoogle(() => ({ iss: 'accounts.google.com', aud: 'cid', nonce, exp: Date.now() / 1000 + 60, email: 'admin@gmail.com', email_verified: true }));
  const google = createGoogleLogin({ clientId: 'cid', clientSecret: 'sec', redirectUri: 'https://shop.test/admin/auth/google/callback', emails: parseEmails('admin@gmail.com'), fetchImpl: f.fetchImpl });
  const repos = { 'o/main': repoWith() };
  const gh = fakeGitHub(repos);
  const store = createStore({ gh, categories, targets: [{ repo: 'o/main', name: 'main' }], processImage: async (b) => b });
  const config = { ...loadConfig({ TARGETS: 'o/main', ORIGIN: 'https://shop.test' }), cookieSecure: false };
  const server = createServer(config, { store, auth: createAuth({ users: new Map() }), google });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.deepEqual(await (await fetch(`${base}/admin/api/methods`)).json(), { google: true, password: false });
    const start = await fetch(`${base}/admin/auth/google`, { redirect: 'manual' });
    assert.equal(start.status, 302);
    const to = new URL(start.headers.get('location'));
    assert.equal(to.host, 'accounts.google.com');
    nonce = to.searchParams.get('nonce');
    const state = to.searchParams.get('state');
    const oauthCookie = start.headers.get('set-cookie').split(';')[0];
    assert.match(start.headers.get('set-cookie'), /SameSite=Lax/);
    // без cookie браузера (чужий вхід) не пускає
    const forged = await fetch(`${base}/admin/auth/google/callback?code=x&state=${state}`, { redirect: 'manual' });
    assert.equal(forged.headers.get('location'), '/admin/?error=expired');

    const start2 = await fetch(`${base}/admin/auth/google`, { redirect: 'manual' });
    const to2 = new URL(start2.headers.get('location'));
    nonce = to2.searchParams.get('nonce');
    const cb = await fetch(`${base}/admin/auth/google/callback?code=x&state=${to2.searchParams.get('state')}`, { redirect: 'manual', headers: { Cookie: start2.headers.get('set-cookie').split(';')[0] } });
    assert.equal(cb.headers.get('location'), '/admin/');
    const sid = cb.headers.getSetCookie().find((c) => c.startsWith('ch_admin=')).split(';')[0];
    assert.equal((await (await fetch(`${base}/admin/api/me`, { headers: { Cookie: sid } })).json()).user, 'admin@gmail.com');
    const saved = await fetch(`${base}/admin/api/save`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://shop.test', Cookie: sid }, body: JSON.stringify({ changes: { settings: { rate: 41, installPrice: 8500 } } }) });
    assert.equal(saved.status, 200);
    assert.match(gh.done[0].message, /Змінив: admin$/);
    assert.doesNotMatch(gh.done[0].message + gh.done[0].author.name, /gmail/);
    // скасування на боці Google
    const cancel = await fetch(`${base}/admin/auth/google/callback?error=access_denied`, { redirect: 'manual', headers: { Cookie: oauthCookie } });
    assert.equal(cancel.headers.get('location'), '/admin/?error=cancelled');
    // пароль вимкнено: вхід за паролем не працює
    const pw = await fetch(`${base}/admin/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://shop.test' }, body: JSON.stringify({ login: 'x', password: 'y' }) });
    assert.equal(pw.status, 401);
  } finally {
    server.close();
  }
});

test('адмінка на двох доменах: Origin і адреса повернення Google за доменом', async () => {
  const google = createGoogleLogin({ clientId: 'cid', clientSecret: 'sec', emails: parseEmails('a@b.cc'), fetchImpl: async () => ({ ok: false }) });
  const store = createStore({ gh: fakeGitHub({ 'o/main': repoWith() }), categories, targets: [{ repo: 'o/main', name: 'main' }], processImage: async (b) => b });
  const config = { ...loadConfig({ TARGETS: 'o/main', ORIGIN: 'https://main.test, https://tr.test/' }), cookieSecure: false };
  const users = parseUsers(`editor:${hashPassword('very-long-password')}`);
  const server = createServer(config, { store, auth: createAuth({ users }), google });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // fetch не дає підмінити Host, тому звичайний http.request (так приходить запит від nginx)
    const { request } = await import('node:http');
    const locationFor = (host) => new Promise((resolve, reject) => {
      request(`${base}/admin/auth/google`, { headers: { Host: host } }, (r) => { r.resume(); resolve(r.headers.location); }).on('error', reject).end();
    });
    for (const host of ['main.test', 'tr.test']) {
      assert.equal(new URL(await locationFor(host)).searchParams.get('redirect_uri'), `https://${host}/admin/auth/google/callback`);
    }
    const login = (origin) => fetch(`${base}/admin/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ login: 'editor', password: 'very-long-password' }) });
    assert.equal((await login('https://tr.test')).status, 200);
    assert.equal((await login('https://main.test')).status, 200);
    assert.equal((await login('https://evil.test')).status, 403);
  } finally {
    server.close();
  }
});

test('статті: розбір і запис у тому ж форматі, перевірка полів', () => {
  const a = parseArticle(ARTICLE);
  assert.equal(a.data.date, '2026-01-15');
  assert.ok(a.data.title.startsWith('Як обрати'));
  // Розібрана і записана назад стаття не змінюється по суті
  const again = parseArticle(serializeArticle(a));
  assert.deepEqual(again, a);
  const ok = { slug: 'nova-stattia', data: { ...a.data, title: "Кондиціонер у дитячій: що важливо", draft: true }, body: '## Розділ\n\nТекст' };
  assert.equal(cleanArticle(ok, categories).data.title, "Кондиціонер у дитячій: що важливо");
  assert.match(serializeArticle(cleanArticle(ok, categories)), /title: 'Кондиціонер у дитячій: що важливо'\n[\s\S]*draft: true\n---\n\n## Розділ/);
  assert.throws(() => cleanArticle({ ...ok, slug: 'Нова стаття' }, categories), /Адреса/);
  assert.throws(() => cleanArticle({ ...ok, data: { ...ok.data, description: 'коротко' } }, categories), /щонайменше 70/);
  assert.throws(() => cleanArticle({ ...ok, data: { ...ok.data, category: 'kategoriia-a', series: ['nema'] } }, categories), /Немає серії/);
  assert.throws(() => cleanArticle({ ...ok, body: 'текст\n---\nще' }, categories), /---/);
  // Апостроф у заголовку не ламає YAML
  const q = serializeArticle(cleanArticle({ ...ok, data: { ...ok.data, title: "Обслуговування: м'який старт" } }, categories));
  assert.equal(parseArticle(q).data.title, "Обслуговування: м'який старт");
});

test('статті: переноси рядків, довгі тире, тип «новина»', () => {
  const base = { slug: 'novyna', data: { title: 'Новина\nпро \u2014 R32: "що" змінилось', description: 'Рядок один\nрядок два: правила 2025\u20132027 і що вони означають для власника кондиціонера.', excerpt: 'А\n---\nБ', date: '2026-12-30', imageAlt: 'x\ny', kind: 'news' }, body: '# Заголовок\n\nТекст \u2014 тире' };
  const c = cleanArticle(base, categories);
  const back = parseArticle(serializeArticle(c));
  assert.equal(back.data.title, 'Новина про - R32: "що" змінилось');
  assert.match(back.data.description, /рядок два: правила 2025-2027/);
  assert.equal(back.data.kind, 'news');
  assert.equal(back.data.imageAlt, 'x y');
  assert.equal(back.body, '## Заголовок\n\nТекст - тире');
  assert.throws(() => cleanArticle({ ...base, data: { ...base.data, title: 'Коротко' } }, categories), /щонайменше 15/);
});

test('відкат найпершого коміту сайту не видаляє каталог', async () => {
  const repos = { 'o/main': repoWith() };
  const gh = fakeGitHub(repos);
  const store = createStore({ gh, categories, targets: [{ repo: 'o/main', name: 'main' }], processImage: async (b) => b, log: { warn() {} } });
  await store.save({ settings: { rate: 44, installPrice: 8500 } }, {}, 'andy');
  const [c] = (await store.history()).items;
  const read = gh.read;
  gh.read = async (repo, path, ref) => (ref && ref !== 'main' ? null : read(repo, path, ref)); // до цієї зміни файлу не було
  await assert.rejects(store.rollback(c.sha, 'andy'), /не можна відкотити/);
  assert.ok(repos['o/main'].files['src/data/settings.json']);
});

test('банери: перевірка посилань, сайтів і дат', () => {
  const [b] = cleanBanners([{ title: ' Знижка на монтаж ', link: '/catalog/', sites: ['city2', 'x'], from: '2026-12-01', to: '2026-12-31' }]);
  assert.equal(b.title, 'Знижка на монтаж');
  assert.deepEqual(b.sites, ['city2']);
  assert.equal(b.linkText, 'Детальніше');
  assert.ok(b.id);
  assert.throws(() => cleanBanners([{ title: 'x', link: 'javascript:alert(1)' }]), /посилання/);
  assert.throws(() => cleanBanners([{ title: 'x', sites: [] }]), /сайт/);
  assert.throws(() => cleanBanners([{ title: 'x', from: '2026-12-31', to: '2026-12-01' }]), /раніше/);
  assert.throws(() => cleanBanners([{ title: '' }]), /Заповни/);
});

test('статті, банери, історія і відкат в обох репозиторіях', async () => {
  const repos = { 'o/main': repoWith(), 'o/tr': repoWith() };
  const gh = fakeGitHub(repos);
  const store = createStore({ gh, categories, targets: [{ repo: 'o/main', name: 'main' }, { repo: 'o/tr', name: 'tr' }], processImage: async (b) => b, log: { warn() {} } });
  const list = await store.articles();
  assert.equal(list.articles.length, 1);
  assert.ok(list.articles[0].editable);

  const data = { title: 'Як вибрати кондиціонер для спальні', description: 'Тиха робота, потужність і нічний режим: на що дивитися при виборі кондиціонера для спальні, щоб добре спати.', excerpt: 'Коротко про головне.', date: '2026-12-18', image: 'upload:i1', imageAlt: 'Спальня', category: 'kategoriia-a', series: [], draft: false };
  const r1 = await store.saveArticle({ slug: 'kondytsioner-dlia-spalni', isNew: true, data, body: 'Текст статті.' }, { i1: Buffer.from('img') }, 'andy');
  assert.ok(r1.results.every((x) => x.sha));
  for (const repo of Object.values(repos)) {
    const f = repo.files['src/content/articles/kondytsioner-dlia-spalni.md'];
    assert.match(f, /image: \/img\/articles\/kondytsioner-dlia-spalni-[0-9a-f]{10}\.webp/);
    assert.ok(Object.keys(repo.files).some((p) => p.startsWith('public/img/articles/kondytsioner-dlia-spalni-')));
  }
  await assert.rejects(store.saveArticle({ slug: 'kondytsioner-dlia-spalni', isNew: true, data: { ...data, image: '' }, body: 'x' }, {}, 'andy'), /вже є/);

  const r2 = await store.saveBanners([{ title: 'Монтаж у подарунок', link: '/catalog/', sites: ['main'] }], {}, 'andy');
  assert.ok(r2.results.every((x) => x.sha));
  assert.equal(JSON.parse(repos['o/tr'].files['src/data/banners.json']).items[0].title, 'Монтаж у подарунок');
  assert.match(gh.done.at(-1).message, /новий банер «Монтаж у подарунок»/);

  await store.save({ settings: { rate: 44, installPrice: 8500 } }, {}, 'andy');
  await store.save({ settings: { rate: 43, installPrice: 9000 } }, {}, 'editor');

  const h = await store.history();
  assert.equal(h.items.length, 4);
  assert.equal(h.items[0].who, 'editor');
  assert.match(h.items[0].title, /курс 44 → 43/);

  // Відкат першої зміни курсу: пізніша зміна тих самих даних теж скасується
  const first = h.items[1];
  const plan = await store.rollbackPlan(first.sha);
  assert.deepEqual(plan.files.map((f) => f.label), ['курс і ціна послуги']);
  assert.equal(plan.later.length, 1);
  const rb = await store.rollback(first.sha, 'andy');
  assert.ok(rb.results.every((x) => x.sha));
  for (const repo of Object.values(repos)) assert.equal(JSON.parse(repo.files['src/data/settings.json']).rate, 42);
  // Банер і стаття лишилися
  assert.ok(repos['o/main'].files['src/content/articles/kondytsioner-dlia-spalni.md']);

  // Відкат нової статті видаляє її з обох сайтів
  const art = (await store.history()).items.find((c) => c.title.includes('нова стаття'));
  await store.rollback(art.sha, 'andy');
  for (const repo of Object.values(repos)) assert.equal(repo.files['src/content/articles/kondytsioner-dlia-spalni.md'], undefined);

  const del = await store.deleteArticle('yak-obraty-tovar', 'andy');
  assert.ok(del.results.every((x) => x.sha));
  assert.equal((await store.articles()).articles.length, 0);
  await assert.rejects(store.rollbackPlan('nope'), /Невірна/);
});

test('журнал заявок: читання з кількох сайтів і статуси', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'orders-'));
  const main = join(dir, 'l.jsonl');
  writeFileSync(main, `${JSON.stringify({ id: 'a1', at: '2026-12-18T08:00:00Z', kind: 'order', name: 'Олена', phone: '+380671234567', items: [], total: 0 })}\n{обірваний\n`);
  const files = parseOrderFiles(`mysite:${main},mysite-2:${join(dir, 'nema.jsonl')}`);
  assert.equal(files.length, 2);
  const orders = createOrders({ files, statusFile: join(dir, 'status.json') });
  let r = await orders.list();
  assert.equal(r.orders.length, 1);
  assert.equal(r.orders[0].status, 'new');
  assert.deepEqual(r.problems, []);
  await orders.setStatus('mysite:a1', 'done', 'передзвонили', 'andy');
  r = await orders.list();
  assert.equal(r.orders[0].status, 'done');
  assert.equal(r.orders[0].statusBy, 'andy');
  assert.equal(r.orders[0].note, 'передзвонили');
  await assert.rejects(orders.setStatus('mysite:a1', 'bogus', '', 'andy'), /статус/);
});
