import { products } from '../lib/catalog';

export function GET() {
  const data = products.map((p) => ({
    n: p.name, s: p.slug, c: p.code, p: p.price, i: p.image, t: p.seriesTitle ?? p.categoryTitle,
  }));
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
}
