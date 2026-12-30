import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { readdirSync, readFileSync } from 'node:fs';
import { ARTICLES_CANONICAL } from './src/data/config.mjs';

// SITE_URL і BASE_PATH задаються у GitHub Actions (змінні репозиторію) або в env файлі на VPS.
// Для github.io: SITE_URL=https://<owner>.github.io BASE_PATH=/<repo>
// Для власного домену: SITE_URL=https://example.com.ua BASE_PATH=/
const site = process.env.SITE_URL || 'https://lair.ua';
const base = process.env.BASE_PATH || '/';

// lastmod у sitemap для статей: з полів updated/date у frontmatter
const articleDates = new Map();
for (const f of readdirSync(new URL('./src/content/articles/', import.meta.url))) {
  if (!f.endsWith('.md')) continue;
  const fm = readFileSync(new URL(`./src/content/articles/${f}`, import.meta.url), 'utf8').split('---')[1] || '';
  if (/^draft:\s*true/m.test(fm)) continue;
  const d = fm.match(/^updated:\s*['"]?([\d-]+)/m)?.[1] || fm.match(/^date:\s*['"]?([\d-]+)/m)?.[1];
  if (d) articleDates.set(f.replace(/\.md$/, ''), d);
}
const latestArticle = [...articleDates.values()].sort().at(-1);

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  integrations: [sitemap({
    filter: (page) => !page.includes('/404') && !page.endsWith('/backcall/')
      // копії статей з canonical на інший сайт у sitemap не потрапляють
      && !(ARTICLES_CANONICAL && /\/articles\/[^/]+\/$/.test(page)),
    serialize(item) {
      const m = item.url.match(/\/articles\/([^/]+)\/$/);
      if (m && articleDates.has(m[1])) item.lastmod = new Date(articleDates.get(m[1])).toISOString();
      else if (/\/(articles|news)\/$/.test(item.url) && latestArticle) item.lastmod = new Date(latestArticle).toISOString();
      return item;
    },
  })],
  vite: {
    plugins: [tailwindcss()],
    // Шрифти завжди окремими файлами: вставлені в CSS (data:) блокує CSP сайту (font-src 'self')
    build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
  },
  build: { format: 'directory' },
});
