import { categories, products } from '../lib/catalog';
import { errors } from '../data/errors.mjs';
import { dealers } from '../data/dealers.mjs';
import { posts } from '../lib/posts';

// Товар: s (slug), p (ціна), i (фото). Сторінка: u (адреса), e (код помилки), k (слова, за якими її шукають).
export async function GET() {
  const page = (u: string, n: string, t: string, k = '') => ({ n, t, u, k });
  const manuals = new Map(products.filter((p) => p.pdf).map((p) => [p.pdf!, /ECO-COOL/.test(p.name) ? 'ECO-COOL' : p.seriesTitle ?? 'Випаровувач конденсату']));
  const data = [
    ...products.map((p) => ({ n: p.name, s: p.slug, p: p.price, i: p.image, t: p.seriesTitle ?? p.categoryTitle, k: `${p.size ?? ''} ${p.seriesSlug === 'lito-inverter' ? 'літо лито' : p.seriesSlug === 'master-inverter' ? 'мастер майстер' : ''}`.trim() })),
    ...errors.map((e) => ({ n: `${e.code}: ${e.title}`, t: 'Код помилки', u: `/kody-pomylok/#${e.code.toLowerCase()}`, e: e.code, k: 'помилка код несправність' })),
    page('/warranty/', 'Гарантія і сервіс', 'Умови, строки, винятки', 'гарантійний талон ремонт сервісний центр обслуговування'),
    page('/kody-pomylok/', 'Коди помилок', 'Розшифрування для Master і Lito', 'помилка код несправність дисплей блимає'),
    page('/pidbir/', 'Підбір за площею', 'Калькулятор потужності для кімнати', 'підібрати розрахунок потужність квадратів площа'),
    page('/calc/', 'Калькулятор холодильної камери', 'Розрахунок потужності', 'холодильна камера склад овочі розрахувати'),
    page('/de-kupyty/', 'Де купити', 'Партнери в містах', `магазин дилер купити ${dealers.map((d: { city: string }) => d.city).join(' ')}`),
    page('/contacts/', 'Контакти', 'Телефон, адреса, пошта', 'телефон адреса пошта карта львів офіс'),
    page('/backcall/', 'Залишити заявку', 'Замовлення, монтаж, сервіс', 'замовити заявка монтаж встановлення доставка передзвонити'),
    page('/about/', 'Про LAir', 'Про компанію', 'компанія бренд компресор'),
    ...categories.map((c) => page(`/catalog/${c.slug}/`, c.title, 'Каталог', `ціна ціни прайс вартість купити ${c.series.map((s) => s.title).join(' ')}`)),
    ...[...manuals].map(([u, n]) => page(u, `Інструкція ${n}`, 'PDF', 'інструкція паспорт керівництво посібник pdf')),
    ...(await posts('news')).map((a) => page(`/articles/${a.id}/`, a.data.title, 'Новина', a.data.description)),
    ...(await posts('article')).map((a) => page(`/articles/${a.id}/`, a.data.title, 'Порада', a.data.description)),
  ];
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
}
