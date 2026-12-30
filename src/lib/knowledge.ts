// Дані для помічника: /assistant.json (довідковий режим у браузері) і /assistant-context.txt (системний контекст для chat/).
import { categories, products } from './catalog';
import { SITE, WARRANTY, url, priceLabel } from './site';
import { dealers, phoneLabel } from '../data/dealers.mjs';
import { errors } from '../data/errors.mjs';
import { faq } from '../data/faq.mjs';

const w = WARRANTY as Record<string, string>;

export const knowledge = {
  contact: { phone: SITE.phones[0].label, email: SITE.email, service: SITE.serviceEmail, address: SITE.address },
  products: products.map((p) => ({
    name: p.name, url: url(`/product/${p.slug}/`), price: p.price, size: p.size, cat: p.categorySlug, series: p.seriesSlug,
    card: p.cardSpecs.map(([k, v]) => `${k}: ${v}`).join(', '), pdf: p.pdf ? url(p.pdf) : null,
  })),
  errors: errors.map((e) => ({ code: e.code, title: e.title, cause: e.cause, user: e.user })),
  dealers: dealers.map((d) => ({ city: d.city, text: `${d.name}, ${d.street}, ${d.phones.map(phoneLabel).join(', ')}` })),
  warranty: categories.map((c) => ({ cat: c.slug, title: c.title, term: w[c.slug] })),
  pages: {
    sizing: url('/pidbir/'), errors: url('/kody-pomylok/'), warranty: url('/warranty/'), dealers: url('/de-kupyty/'), order: url('/backcall/'), contacts: url('/contacts/'),
    care: url('/articles/dohliad-za-kondytsionerom/'), calc: url('/calc/'), r32: url('/articles/freon-r32/'),
    ac: url('/catalog/kondytsionery/'), cold: url('/catalog/kholodylni-ahrehaty/'), evaporator: url('/catalog/vyparnyky-kondensatu/'),
    master: url('/catalog/kondytsionery/master-inverter/'), lito: url('/catalog/kondytsionery/lito-inverter/'),
  },
};
export type Knowledge = typeof knowledge;

/** Стислий опис усього каталогу й умов для AI. Однакові для серії параметри пишуться один раз. */
export function contextText(): string {
  const out = [`# ${SITE.name}`, SITE.about, `Телефон: ${SITE.phones[0].label}. Продаж: ${SITE.email}. Сервіс: ${SITE.serviceEmail}. Адреса: ${SITE.address}.`, ''];
  for (const c of categories) {
    out.push(`## ${c.title} (${url(`/catalog/${c.slug}/`)}), гарантія ${w[c.slug]}`);
    const groups = c.series.length ? c.series.map((s) => ({ title: s.title, path: `/catalog/${c.slug}/${s.slug}/`, note: `${s.lead} Особливості: ${s.features.join('; ')}. ${s.extra ?? ''}`, items: s.products })) : [{ title: '', path: '', note: c.description, items: c.products }];
    for (const g of groups) {
      if (g.title) out.push(`### ${g.title} (${url(g.path)})`);
      out.push(g.note.trim());
      const labels = [...new Set(g.items.flatMap((p) => p.specs.map((s) => s.label)))];
      const v = (p: (typeof products)[number], l: string) => p.specs.find((s) => s.label === l)?.value ?? '-';
      const same = g.items.length > 1 ? labels.filter((l) => new Set(g.items.map((p) => v(p, l))).size === 1) : [];
      if (same.length) out.push(`Однаково для всіх моделей: ${same.map((l) => `${l}: ${v(g.items[0], l)}`).join('; ')}.`);
      for (const p of g.items) out.push(`- [${p.name}](${url(`/product/${p.slug}/`)}), ціна: ${priceLabel(p.price)}. ${labels.filter((l) => !same.includes(l)).map((l) => `${l}: ${v(p, l)}`).join('; ')}.`);
    }
    out.push('');
  }
  out.push('## Підбір потужності', `100 Вт на 1 м² при стелі 2,7 м; вища стеля пропорційно більше; сонячна сторона +15%; кожна людина понад двох +100 Вт; кожен прилад, що гріється, +300 Вт. Калькулятор: ${url('/pidbir/')}. Калькулятор холодильної камери: ${url('/calc/')}.`, '');
  out.push('ECO-COOL тримає всередині від 0 до +25 °C. Для морозильної камери (нижче 0 °C) ці агрегати не пропонуй: направ до менеджера. Цін на монтаж і доставку та графіка роботи в довіднику немає: їх підкаже менеджер.', '');
  out.push(`## Коди помилок Master і Lito (${url('/kody-pomylok/')})`, ...errors.map((e) => `- ${e.code}: ${e.title}. ${e.cause} ${e.user}`), '');
  out.push(`## Де купити (${url('/de-kupyty/')})`, ...knowledge.dealers.map((d) => `- ${d.city}: ${d.text}`), '');
  out.push(`## Гарантія (${url('/warranty/')})`, 'Потрібні гарантійний талон, дотримання вимог монтажу і щорічне обслуговування з відміткою в талоні. Не поширюється на механічні пошкодження, стрибки напруги, неавторизований ремонт, природний знос.', '');
  out.push(`## Догляд (${knowledge.pages.care})`, 'Фільтр мити мильною водою до 40 °C, сушити на повітрі, перед чищенням знеструмити на 5 хвилин.', '');
  out.push('## Часті питання', ...faq.map((f) => `- ${f.q} ${f.a}`), '', `Заявка на сайті: ${url('/backcall/')}`);
  return out.join('\n') + '\n';
}
