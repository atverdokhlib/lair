// Спільні правила для товарів з catalog.json і local-items.json: сайт (src/lib/catalog.ts),
// postbuild і адмінка мають рахувати однаково.

/** Прихований в адмінці товар не потрапляє на сайт (сторінки, пошук, prices.json, sitemap). */
export const isVisible = (m) => !m?.hidden;

/**
 * Ціна в грн. Фіксована priceUah (local-items.json або задана в адмінці) має перевагу,
 * інакше priceUsd за курсом. 0 означає "Ціну уточнюйте".
 */
export function uahOf(m, rate) {
  const fixed = Number(m?.priceUah);
  if (fixed > 0) return Math.round(fixed);
  const usd = Number(m?.priceUsd);
  return usd > 0 ? Math.round(usd * rate) : 0;
}

// ---------- параметри, які сайт виводить з характеристик (description) ----------
const specOf = (specs, label) => specs.find((s) => s.label === label)?.value ?? '';
const comma = (s) => String(s).replace('.', ',');
const range = (s) => s.replace(/^від\s+/, '').replace(/\s+до\s+/, '…');

// Характеристика → рядок на картці. Порядок важливий: беруться перші три, які знайшлись.
const CARD_RULES = [
  ['Площа приміщення, орієнтовно', 'Площа', (v) => v],
  ['Потужність охолодження, Вт', 'Охолодження', (v) => { const w = parseFloat(v); return w > 0 ? `${comma((w / 1000).toFixed(1))} кВт` : ''; }],
  ['Потужність, BTU', 'Потужність', (v) => `${v} BTU`],
  ['Температура в камері', 'У камері', range, 'Потік повітря, м³/год'],
  ['Потік повітря, м³/год', 'Потік повітря', (v) => `${v} м³/год`],
  ['Споживана потужність, Вт', 'Споживання', (v) => `${v} Вт`],
  ['Робота надворі', 'Надворі', range],
  ['Рівень шуму внутрішнього блоку, дБ(А)', 'Шум, від', (v) => { const n = parseFloat(v); return n > 0 ? `${comma(n)} дБ` : ''; }],
];

/** Три ключові параметри для картки: з характеристик, щоб після правки в адмінці картка не розходилась з ними. */
export function cardOf(specs, card) {
  if (Array.isArray(card) && card.length) return card;
  const out = [];
  for (const [label, title, show, needs] of CARD_RULES) {
    const v = specOf(specs, label);
    if (v && show(v) && (!needs || specOf(specs, needs))) out.push([title, show(v)]);
    if (out.length === 3) return out;
  }
  const first = specs.filter((s) => s.value).slice(0, 3).map((s) => [s.label, s.value]);
  return out.length >= 2 ? out : first;
}

// Типорозмір за номінальною потужністю: 2,5 кВт або 9000 BTU це 09
/** @type {[string, number, number][]} */
const SIZES = [['09', 2500, 9000], ['12', 3500, 12000], ['18', 5000, 18000], ['24', 7100, 24000]];
/** @returns {string | null} */
export function sizeOf(specs) {
  const w = parseFloat(specOf(specs, 'Потужність охолодження, Вт'));
  const btu = parseFloat(specOf(specs, 'Потужність, BTU'));
  return SIZES.find(([, kw, b]) => (w > 0 ? Math.abs(w - kw) <= kw * 0.12 : btu === b))?.[0] ?? null;
}

/** На сайті немає довгих тире: замінюємо їх на короткий дефіс. */
export const noLongDash = (s) => s.replace(/(\d)[\u2013\u2014](\d)/g, '$1-$2').replace(/[ \t]*[\u2013\u2014][ \t]*/g, ' - ');
