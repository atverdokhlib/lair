import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SMTPServer } from 'smtp-server';
import { createServer, loadConfig, pricesLoader } from '../server.mjs';
import { writeFileSync, mkdtempSync, utimesSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validate, compose, rateLimiter, composeReceipt, receiptLimiter } from '../lib.mjs';

const inbox = [];
let smtp, app, base;
const ordersFile = join(mkdtempSync(join(tmpdir(), 'orders-')), 'orders.jsonl');

before(async () => {
  smtp = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    onAuth: (a, s, cb) => (a.username === 'shop' && a.password === 'secret' ? cb(null, { user: 'shop' }) : cb(new Error('bad auth'))),
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (d) => (raw += d));
      stream.on('end', () => { inbox.push({ raw, to: session.envelope.rcptTo.map((r) => r.address), from: session.envelope.mailFrom.address }); cb(); });
    },
  });
  await new Promise((r) => smtp.listen(0, '127.0.0.1', r));
  const c = loadConfig({
    SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.server.address().port), SMTP_SECURE: 'false',
    SMTP_USER: 'shop', SMTP_PASS: 'secret',
    MAIL_FROM: 'Сайт <site@example.com>', MAIL_TO: 'manager@example.com',
    SITE_URL: 'https://shop.example', ALLOWED_ORIGINS: 'https://owner.github.io', SITE_LABEL: '',
    RATE_MAX: '3', ORDERS_FILE: ordersFile, CUSTOMER_RECEIPT: 'false',
  });
  c.smtp.ignoreTLS = true;
  app = createServer(c);
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.address().port}`;
});
after(() => { app.close(); smtp.close(); });

const post = (kind, body, { origin = 'https://shop.example', ip = '1.1.1.1' } = {}) =>
  fetch(`${base}/api/mail/${kind}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'X-Real-IP': ip }, body: JSON.stringify(body) });

const order = { orderId: 'a1b2c3', name: 'Олена', phone: '067 123 45 67', email: 'olena@example.com', message: 'Подзвоніть після 18', elapsed: 9000,
  items: [{ name: 'Кондиціонер CH-S09', code: '4512', qty: 2, price: 21000 }, { name: 'Монтаж', code: '', qty: 1, price: 8500 }] };

test('замовлення доходить листом з усіма даними', async () => {
  const r = await post('order', order);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { success: true });
  const m = inbox.at(-1);
  assert.deepEqual(m.to, ['manager@example.com']);
  assert.equal(m.from, 'site@example.com');
  const raw = Buffer.from(m.raw).toString();
  assert.match(raw, /Reply-To: olena@example.com/);
  assert.match(raw, /Subject: =\?UTF-8\?/);
});

test('текст листа', () => {
  const v = validate('order', order);
  const { subject, text } = compose('order', v.data, { label: '[Сайт: Місто-2]' });
  assert.equal(subject, '[Сайт: Місто-2] Нове замовлення №a1b2c3');
  assert.match(text, /1\. Кондиціонер CH-S09 \(код 4512\)/);
  assert.match(text, /2 шт\. × 21 000 грн = 42 000 грн/);
  assert.match(text, /Разом: 50 500 грн/);
  assert.match(text, /Телефон: \+380671234567/);
  assert.doesNotMatch(text, /[–—]/);
});

test('зворотний дзвінок', async () => {
  const r = await post('backcall', { name: 'Іван', phone: '+380 98 109 49 39', email: '-', message: 'Потрібна консультація', elapsed: 5000 }, { origin: 'https://owner.github.io', ip: '2.2.2.2' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://owner.github.io');
  assert.match(inbox.at(-1).raw, /Content-Type: text\/plain/);
  assert.doesNotMatch(inbox.at(-1).raw, /^Reply-To:/m);
});

test('чужий сайт, бот і сміття відхиляються', async () => {
  const n = inbox.length;
  assert.equal((await post('order', order, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('order', { ...order, website: 'http://spam' })).status, 400);
  assert.equal((await post('order', { ...order, elapsed: 100 })).status, 400);
  assert.equal((await post('order', { ...order, phone: '123' })).status, 400);
  assert.equal((await post('order', { ...order, items: [] })).status, 400);
  assert.equal((await post('order', { ...order, name: 'x'.repeat(500) })).status, 400);
  assert.equal((await post('backcall', { ...order, message: '' })).status, 400);
  assert.equal((await post('other', order)).status, 404);
  const big = await fetch(`${base}/api/mail/order`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://shop.example' }, body: 'x'.repeat(40000) }).catch(() => ({ status: 413 }));
  assert.equal(big.status, 413);
  assert.equal(inbox.length, n);
});

test('заголовки не можна підмінити через ім\'я', async () => {
  const r = await post('backcall', { name: 'A\r\nBcc: victim@example.com', phone: '0671234567', message: 'hi', elapsed: 5000 }, { ip: '3.3.3.3' });
  assert.equal(r.status, 200);
  const raw = inbox.at(-1).raw;
  assert.doesNotMatch(raw, /^Bcc:/m);
  assert.deepEqual(inbox.at(-1).to, ['manager@example.com']);
});

test('ліміт частоти з однієї IP', async () => {
  const ip = '9.9.9.9';
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await post('backcall', { name: 'Б', phone: '0671234567', message: 'тест', elapsed: 5000 }, { ip })).status);
  assert.deepEqual(codes, [200, 200, 200, 429]);
});

test('ліміт для всіх разом', () => {
  let t = 0;
  const allow = rateLimiter({ max: 100, maxTotal: 2, now: () => t });
  assert.equal(allow('a'), true);
  assert.equal(allow('b'), true);
  assert.equal(allow('c'), false);
  t += 61 * 60_000;
  assert.equal(allow('c'), true);
});

test('preflight і health', async () => {
  const o = await fetch(`${base}/api/mail/order`, { method: 'OPTIONS', headers: { Origin: 'https://owner.github.io' } });
  assert.equal(o.status, 204);
  const h = await (await fetch(`${base}/api/mail/health`)).json();
  assert.deepEqual(h, { ok: true, configured: true });
});

test('без SMTP відповідає 503, але заявка лишається в журналі', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'orders-')), 'orders.jsonl');
  const s = createServer(loadConfig({ SITE_URL: 'https://shop.example', ORDERS_FILE: file }));
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const send = (b) => fetch(`http://127.0.0.1:${s.address().port}/api/mail/backcall`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://shop.example' }, body: JSON.stringify(b) });
  assert.equal((await send({})).status, 400);
  assert.equal((await send({ name: 'Олена', phone: '0671234567', message: 'Подзвоніть', elapsed: 9000 })).status, 503);
  const [o] = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(o.name, 'Олена'); assert.equal(o.mail, 'error');
  s.close();
});

test('кирилиця не псується, коли тіло приходить частинами', async () => {
  const body = Buffer.from(JSON.stringify({ name: 'Їжак', phone: '0671234567', message: 'Потрібен кондиціонер', elapsed: 9000 }));
  const { request } = await import('node:http');
  const status = await new Promise((ok, no) => {
    const r = request(`${base}/api/mail/backcall`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://shop.example', 'X-Real-IP': '7.7.7.7', 'Content-Length': body.length } }, (res) => { res.resume(); ok(res.statusCode); });
    r.on('error', no);
    const cut = body.indexOf(Buffer.from('ї'.toUpperCase())) + 1; // посередині літери
    r.write(body.subarray(0, cut)); setTimeout(() => r.end(body.subarray(cut)), 50);
  });
  assert.equal(status, 200);
  const last = readFileSync(ordersFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).at(-1);
  assert.equal(last.name, 'Їжак');
});

test('звірка цін з каталогом сайту позначає розбіжності', () => {
  const prices = { install: 8500, items: { 4512: 21000, 777: 15000 } };
  const items = [
    { name: 'Кондиціонер CH-S09', code: '4512', qty: 1, price: 21000 },
    { name: 'Кондиціонер дешевше', code: '777', qty: 1, price: 100 },
    { name: 'Невідомий', code: '999', qty: 1, price: 5000 },
    { name: 'Стандартний монтаж: CH-S09', code: '', qty: 1, price: 1 },
  ];
  const { text } = compose('order', { orderId: 'x1', name: 'А', phone: '+380671234567', email: '', message: '', items }, { prices });
  assert.equal((text.match(/УВАГА/g) || []).length, 3);
  assert.match(text, /на сайті зараз 15 000 грн/);
  assert.match(text, /на сайті зараз 8 500 грн/);
  assert.match(text, /немає в каталозі/);
  const plain = compose('order', { orderId: 'x1', name: 'А', phone: '+380671234567', email: '', message: '', items }, {});
  assert.doesNotMatch(plain.text, /УВАГА/);
});

test('позначка сайту з повідомлення потрапляє в тему, якщо SITE_LABEL порожній', () => {
  const d = { name: 'Іван', phone: '+380671234567', email: '', message: '[Сайт: Місто-2]\nПередзвоніть' };
  assert.match(compose('backcall', d).subject, /^\[Сайт: Місто-2\] Запит на дзвінок/);
  assert.match(compose('backcall', { ...d, message: 'Просто текст [Сайт: X]' }).subject, /^Запит на дзвінок/);
  assert.match(compose('backcall', d, { label: '[Сайт: Місто-1]' }).subject, /^\[Сайт: Місто-1\] /);
});

test('prices.json перечитується після нової збірки, без файлу звірки немає', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'prices-')), 'prices.json');
  const load = pricesLoader(f);
  assert.equal(load(), null);
  writeFileSync(f, JSON.stringify({ install: 8500, items: { 1: 100 } }));
  assert.equal(load().items[1], 100);
  writeFileSync(f, JSON.stringify({ install: 8500, items: { 1: 200 } }));
  utimesSync(f, new Date(), new Date(Date.now() + 5000));
  assert.equal(load().items[1], 200);
  assert.equal(pricesLoader('')(), null);
});

test('кожна заявка записується в журнал для адмінки', async () => {
  const lines = readFileSync(ordersFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const o = lines.find((x) => x.kind === 'order' && x.orderId === 'a1b2c3');
  assert.ok(o, 'замовлення є в журналі');
  assert.equal(o.mail, 'sent');
  assert.equal(o.phone, '+380671234567');
  assert.equal(o.total, 2 * 21000 + 8500);
  assert.equal(o.items.length, 2);
  assert.ok(lines.some((x) => x.kind === 'backcall'));
  assert.equal(new Set(lines.map((x) => x.id)).size, lines.length, 'id унікальні');
});

test('підтвердження клієнту: сталий текст без даних з форми, раз на адресу', async () => {
  const c = loadConfig({ SMTP_HOST: 'x', MAIL_FROM: 'Сайт <site@example.com>', MAIL_TO: 'manager@example.com', SITE_URL: 'https://shop.example' });
  const sent = [];
  const srv = createServer(c, { sendMail: async (m) => { sent.push(m); if (m.to?.address === 'fail@example.com') throw new Error('bounce'); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const go = (email, ip = '1.1.1.1') => fetch(`http://127.0.0.1:${srv.address().port}/api/mail/backcall`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://shop.example', 'X-Real-IP': ip },
    body: JSON.stringify({ name: 'СПАМ-ІМʼЯ', phone: '0671234567', email, message: 'СПАМ https://evil.example', elapsed: 9000 }),
  }).then(async (r) => { await r.json(); await new Promise((ok) => setTimeout(ok, 20)); return r.status; });
  const receipts = () => sent.filter((m) => m.to?.address);
  assert.equal(await go('client@example.com'), 200);
  assert.equal(receipts().length, 1);
  assert.equal(receipts()[0].to.address, 'client@example.com');
  assert.doesNotMatch(JSON.stringify(receipts()[0]), /СПАМ|evil|0671234567/);
  assert.equal(await go('Client+2@example.com', '2.2.2.2'), 200);
  assert.equal(await go(''), 200);
  assert.equal(receipts().length, 1, 'та сама скринька вдруге не отримує');
  assert.equal(await go('fail@example.com', '3.3.3.3'), 200, 'збій підтвердження не ламає заявку');
  assert.equal(await go('a@example.com,b@example.com', '4.4.4.4'), 400);
  assert.equal(sent.filter((m) => m.to === 'manager@example.com').length, 4);
  srv.close();
});

test('підтвердження: ліміти на адресу, IP і добу', () => {
  let t = 0;
  const allow = receiptLimiter({ daily: 4, perIp: 2, now: () => t });
  assert.deepEqual([allow('a@x.ua', '1'), allow('A@x.ua', '2'), allow('b@x.ua', '1'), allow('c@x.ua', '1')], [true, false, true, false]);
  assert.deepEqual([allow('d@x.ua', '3'), allow('e@x.ua', '4'), allow('f@x.ua', '5')], [true, true, false]);
  t = 25 * 3600_000;
  assert.equal(allow('a@x.ua', '1'), true);
  assert.match(composeReceipt({ contact: { phone: '123', email: 'i@x.ua' } }).text, /телефон 123, пошта i@x\.ua/);
});
