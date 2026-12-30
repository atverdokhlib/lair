// Перевірка зібраного сайту: биті посилання, заголовки і описи для пошуку, один h1, alt, JSON-LD, довгі тире, старі заглушки.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
const dist = new URL('../dist/', import.meta.url).pathname;
const base = (process.env.BASE_PATH || '/').replace(/\/$/, '');
const bad = [], warn = [];
const soft = process.env.CONTENT_WARN === '1'; // у публікації зауваження до текстів не зупиняють сайт
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const files = walk(dist);
const seen = { title: new Map(), description: new Map() };
const un = (s) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
for (const f of files.filter((x) => /\.(html|txt|json|xml|webmanifest)$/.test(x))) {
  const s = readFileSync(f, 'utf8'), r = relative(dist, f), err = (m) => (soft && /^articles\//.test(r) ? warn : bad).push(`${r}: ${m}`), text = (m) => (soft ? warn : bad).push(`${r}: ${m}`);
  if (/[\u2013\u2014]/.test(s)) text('довге тире');
  if (/example\.com|Назва Магазину|\/cart\/|undefined|NaN/.test(s) && !r.startsWith('calc/')) err('заглушка або порожнє значення');
  if (!f.endsWith('.html') || r.startsWith('calc/')) continue;
  const ids = new Set([...s.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const markup = s.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/g, '$1');
  for (const m of markup.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const u = un(m[1]);
    if (/^(https?:|mailto:|tel:|data:)/.test(u)) continue;
    if (u.startsWith('#')) { if (u.length > 1 && !ids.has(u.slice(1))) err(`немає якоря ${u}`); continue; }
    if (!u.startsWith(`${base}/`)) { err(`посилання без BASE_PATH: ${u}`); continue; }
    const p = join(dist, decodeURIComponent(u.slice(base.length).split(/[?#]/)[0]));
    if (!existsSync(p) || (statSync(p).isDirectory() && !existsSync(join(p, 'index.html')))) err(`бите посилання ${u}`);
  }
  for (const m of s.matchAll(/<img\b[^>]*>/g)) if (!/\salt(=|\s|>)/.test(m[0])) err('img без alt');
  for (const m of s.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) try { JSON.parse(m[1]); } catch { err('JSON-LD'); }
  if ((s.match(/<h1[\s>]/g) || []).length !== 1) err('має бути один h1');
  if (r === '404.html') continue;
  const title = un(s.match(/<title>(.*?)<\/title>/)?.[1] || ''), description = un(s.match(/name="description" content="([^"]*)"/)?.[1] || '');
  if (title.length < 15 || title.length > 70) text(`title ${title.length}: ${title}`);
  if (description.length < 70 || description.length > 175) text(`description ${description.length}: ${description}`);
  for (const [k, v] of Object.entries({ title, description })) { if (seen[k].has(v)) text(`${k} як у ${seen[k].get(v)}`); seen[k].set(v, r); }
}
if (warn.length) console.warn(`Зауваження до текстів:\n${warn.join('\n')}`);
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log(`check-dist: ${files.filter((f) => f.endsWith('.html')).length} сторінок без зауважень`);
