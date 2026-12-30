// Новини і статті з src/content/articles: опубліковані, найновіші першими.
import { getCollection, type CollectionEntry } from 'astro:content';
export type Post = CollectionEntry<'articles'>;

export async function posts(kind?: 'news' | 'article'): Promise<Post[]> {
  const list = await getCollection('articles', (a) => !a.data.draft && (!kind || a.data.kind === kind));
  return list.sort((a, b) => +b.data.date - +a.data.date || Number(b.data.kind === 'news') - Number(a.data.kind === 'news') || a.id.localeCompare(b.id));
}
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const longDate = (d: Date) => d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
