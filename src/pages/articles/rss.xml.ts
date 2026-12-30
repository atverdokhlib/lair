import { posts } from '../../lib/posts';
import type { APIContext } from 'astro';
import { SITE, url } from '../../lib/site';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function GET({ site }: APIContext) {
  const abs = (p: string) => new URL(url(p), site).href;
  const items = await posts();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(`Новини і поради ${SITE.name}`)}</title>
<link>${abs('/articles/')}</link>
<atom:link href="${abs('/articles/rss.xml')}" rel="self" type="application/rss+xml" />
<description>Новини кліматичної техніки щосереди і практичні поради</description>
<language>uk</language>
${items.map((a) => `<item>
<title>${esc(a.data.title)}</title>
<link>${abs(`/articles/${a.id}/`)}</link>
<category>${a.data.kind === 'news' ? 'Новини' : 'Поради'}</category>
<guid>${abs(`/articles/${a.id}/`)}</guid>
<pubDate>${a.data.date.toUTCString()}</pubDate>
<description>${esc(a.data.description)}</description>
</item>`).join('\n')}
</channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
