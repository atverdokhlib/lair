// Після збірки: redirect-сторінки для старих URL, robots.txt, manifest і llms.txt.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { categories } from '../src/data/categories.mjs';
import { RATE, SITE, WARRANTY } from '../src/data/config.mjs';
import { isVisible, uahOf } from '../src/data/items.mjs';

const site = (process.env.SITE_URL || 'https://lair.com.ua').replace(/\/$/, '');
const base = (process.env.BASE_PATH || '/').replace(/\/$/, '');
const dist = new URL('../dist/', import.meta.url).pathname;
const catalog = JSON.parse(await readFile(new URL('../src/data/catalog.json', import.meta.url), 'utf8'));
// Локальні розділи, як у src/lib/catalog.ts
const local = { 'local-items': JSON.parse(await readFile(new URL('../src/data/local-items.json', import.meta.url), 'utf8')) };

const page = (to) => `<!doctype html><html lang="uk"><head><meta charset="utf-8"><title>Сторінка переїхала</title>
<meta name="robots" content="noindex"><link rel="canonical" href="${site}${base}${to}"><meta http-equiv="refresh" content="0; url=${base}${to}">
</head><body><p>Сторінка переїхала: <a href="${base}${to}">${base}${to}</a></p></body></html>`;

// Редиректи зі старих адрес попереднього сайту: додайте пари [стара, нова] сюди,
// а для розділів задайте поле legacy в categories.mjs (/catalog/<legacy>/ -> /catalog/<slug>/).
const redirects = new Map([
]);
for (const c of categories) if (c.legacy) redirects.set(`/catalog/${c.legacy}/`, `/catalog/${c.slug}/`);

let n = 0;
for (const [from, to] of redirects) {
  const dir = join(dist, from);
  if (from.includes('..')) continue;
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'index.html'), page(to));
  n++;
}

await writeFile(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: ${base}/admin/\n\nSitemap: ${site}${base}/sitemap-index.xml\n`);
await writeFile(join(dist, 'manifest.webmanifest'), JSON.stringify({
  name: SITE.name, short_name: SITE.shortName, lang: 'uk', start_url: `${base}/`, scope: `${base}/`,
  display: 'standalone', background_color: '#ffffff', theme_color: '#262b29',
  icons: [{ src: `${base}/apple-touch-icon.png`, sizes: '180x180', type: 'image/png' }, { src: `${base}/icon-512.png`, sizes: '512x512', type: 'image/png' }],
}, null, 1));

// llms.txt: короткий опис магазину для AI-асистентів (llmstxt.org)
const { faq } = await import('../src/data/faq.mjs');
const abs = (p) => `${site}${base}${p}`;
const lines = [
  `# ${SITE.name}`,
  '',
  `> ${SITE.description}`,
  '',
  `- Адреса: ${SITE.address}`,
  `- Телефон: ${SITE.phones.map((p) => p.label).join(', ')}`,
  `- Гарантія: ${categories.map((c) => `${c.title.toLowerCase()} ${WARRANTY[c.slug]}`).join(', ')}`,
  '',
  '## Каталог',
  '',
];
for (const c of categories) {
  const all = (c.local ? local[c.local].items : Object.values(catalog.categories[c.slug] || {}).flat()).filter(isVisible);
  const uah = (m) => uahOf(m, RATE);
  const priced = all.filter((m) => uah(m) > 0 && !/аксесуар|комплект|модуль/i.test(m.name));
  const from = priced.length ? `, ціни від ${Math.min(...priced.map(uah)).toLocaleString('uk-UA').replace(/[\u00a0\u202f]/g, ' ')} грн` : '';
  const ser = c.series ? ` Серії: ${c.series.map((x) => x.title).join(', ')}.` : '';
  lines.push(`- [${c.title}](${abs(`/catalog/${c.slug}/`)}): моделей у каталозі ${all.length}${from}.${ser}`);
}
lines.push('', '## Покупцям', '',
  `- [Підбір за площею](${abs('/pidbir/')}): потужність кондиціонера для кімнати`,
  `- [Калькулятор холодильної камери](${abs('/calc/')})`,
  `- [Коди помилок](${abs('/kody-pomylok/')}): розшифрування для Master і Lito`,
  `- [Гарантія і сервіс](${abs('/warranty/')}): строки, умови, винятки`,
  `- [Новини](${abs('/news/')}): щосереди, про галузь і техніку`,
  `- [Де купити](${abs('/de-kupyty/')}): партнери в містах`,
  `- [Контакти](${abs('/contacts/')})`,
  `- [Повні характеристики одним текстом](${abs('/assistant-context.txt')})`,
  '', '## Новини і поради', '');
// Статті з src/content/articles (frontmatter title і description), найновіші першими
const { readdir } = await import('node:fs/promises');
const artDir = new URL('../src/content/articles/', import.meta.url);
const arts = [];
for (const f of (await readdir(artDir)).filter((x) => x.endsWith('.md'))) {
  const fm = (await readFile(new URL(f, artDir), 'utf8')).split('---')[1] || '';
  if (/^draft:\s*true/m.test(fm)) continue;
  const get = (k) => fm.match(new RegExp(`^${k}:\\s*['"]?(.*?)['"]?\\s*$`, 'm'))?.[1].replace(/''/g, "'") || '';
  arts.push({ slug: f.replace(/\.md$/, ''), title: get('title'), description: get('description'), date: get('date') });
}
for (const a of arts.sort((x, y) => y.date.localeCompare(x.date))) lines.push(`- [${a.title}](${abs(`/articles/${a.slug}/`)}): ${a.description}`);
lines.push('', '## Часті питання', '');
for (const f of faq) lines.push(`### ${f.q}`, '', f.a, '');
lines.push('## Optional', '', `- [Повна карта сайту](${abs('/sitemap-index.xml')})`, ...(SITE.catalogPdf ? [`- [Каталог, PDF](${abs(SITE.catalogPdf)})`] : []), '');
await writeFile(join(dist, 'llms.txt'), lines.join('\n'));
await writeFile(join(dist, '.nojekyll'), '');
console.log(`postbuild: ${n} redirect-сторінок, robots.txt, manifest, llms.txt`);
