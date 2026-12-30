import raw from '../data/catalog.json';
import localItems from '../data/local-items.json';
import { categories as CATS, slugify } from '../data/categories.mjs';
export { slugify };
import { isAccessory, SITE } from './site';
import { cardOf, isVisible, sizeOf, uahOf } from '../data/items.mjs';

export interface Spec { label: string; value: string }
export interface Product {
  id: string;
  code: number;
  name: string;
  displayName: string;
  slug: string;
  apiCategory: string;
  apiSubcategory: string;
  categorySlug: string;
  categoryTitle: string;
  seriesSlug: string | null;
  seriesTitle: string | null;
  seriesApi: string | null;
  price: number;
  weight: number | null;
  manufacturer: string;
  functions: Spec[];
  specs: Spec[];
  minPrice?: number;
  pdf: string | null;
  image: string;
  /** Товар з локального розділу (local-items.json, ціна в грн). */
  local: boolean;
  model: string | null;
  size: string | null;
  about: AboutBlock[];
  /** Ключові параметри для картки товару: [назва, значення]. */
  cardSpecs: [string, string][];
}
export interface AboutBlock { p?: string; h?: string; li?: string[] }
export interface Series { image: string; lead: string; features: string[]; extra?: string; api: string; slug: string; title: string; h1: string; pdf?: string; products: Product[] }
export interface Category {
  slug: string; noun: string; title: string; h1: string; seoTitle: string; short: string; legacy: string; image: string; description: string;
  apiProducts: string | null; series: Series[]; products: Product[];
}

function parseLines(text: string): Spec[] {
  return text
    .split(/;\s*\n|\n|;(?=\s*[А-ЯA-ZІЇЄҐ])/)
    .map((l) => l.replace(/\t/g, ' ').replace(/;$/, '').trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(':');
      return i > 0
        ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() }
        : { label: l, value: '' };
    })
    .filter((s) => s.value !== '' || s.label.length > 0);
}

const LOCAL: Record<string, any> = { 'local-items': localItems };
/** Дані локального розділу в тому ж вигляді, що й з бекенду: { [seriesSlug]: models[] }. */
function localData(key: string): Record<string, any[]> {
  const out: Record<string, any[]> = {};
  for (const m of (LOCAL[key]?.items ?? []) as any[]) if (isVisible(m)) (out[m.series] ??= []).push(m);
  return out;
}

/** «Lito Inverter AIR-L09ILI» → «Кондиціонер LAir Lito Inverter AIR-L09ILI». */
function fullName(name: string, noun: string): string {
  const n = name.charAt(0).toUpperCase() + name.slice(1);
  if (!noun || n.toLowerCase().startsWith(noun.toLowerCase())) return n;
  return `${noun} ${n.toLowerCase().includes(SITE.brand.toLowerCase()) ? '' : `${SITE.brand} `}${n}`;
}

const used = new Set<string>();
const all: Product[] = [];

export const categories: Category[] = CATS.map((c: any) => {
  const data = c.local ? localData(c.local) : (raw as any).categories[c.slug] || {};
  const build = (m: any, series: any | null): Product => {
    // slug у даних постійний: після перейменування товару його адреса не змінюється
    let slug: string = m.slug || slugify(m.name);
    if (used.has(slug)) slug = `${slug}-${m.code}`;
    used.add(slug);
    const specs = parseLines(m.description || '');
    const local = Boolean(c.local);
    const p: Product = {
      id: String(m.id ?? m.code), code: m.code, name: m.name, slug,
      // Повна назва для заголовків: поле title товару, інакше «Кондиціонер LAir <назва>»
      displayName: m.title || fullName(m.name, c.noun),
      apiCategory: m.category ?? c.slug, apiSubcategory: m.subcategory ?? series?.slug ?? '',
      categorySlug: c.slug, categoryTitle: c.title,
      seriesSlug: series?.slug ?? null, seriesTitle: series?.title ?? null, seriesApi: series?.api ?? null,
      price: uahOf(m, SITE.rate),
      weight: m.weight ?? null, manufacturer: m.manufacturer || SITE.brand || '',
      functions: parseLines(m.functions || '').filter((f) => /так/i.test(f.value)),
      specs,
      pdf: m.pdf ?? series?.pdf ?? null,
      image: m.image || SITE.placeholder,
      local,
      model: m.model ?? null, size: sizeOf(specs),
      about: m.about ?? [],
      cardSpecs: cardOf(specs, m.card) as [string, string][],
    };
    all.push(p);
    return p;
  };
  const series: Series[] = (c.series || []).map((s: any) => ({ ...s, h1: s.h1 ?? s.title, api: s.api ?? '', image: s.image ?? c.image, lead: s.lead ?? '', features: s.features ?? [], products: (data[s.slug] || []).filter(isVisible).map((m: any) => build(m, s)) }));
  const flat: Product[] = c.series ? [] : (data._all || []).filter(isVisible).map((m: any) => build(m, null));
  const products = c.series ? series.flatMap((s) => s.products) : flat;
  return {
    slug: c.slug, noun: c.noun, title: c.title, h1: c.h1 ?? c.title, seoTitle: c.seoTitle ?? c.title, short: c.short, legacy: '', image: c.image, description: c.description,
    apiProducts: c.products ?? null, series, products,
  };
});

export const products = all;
/** Розділи й серії, у яких зараз є товари: для меню і головної. Сторінки порожніх розділів лишаються, щоб старі посилання працювали. */
export const shownCategories: Category[] = categories.filter((c) => c.products.length).map((c) => ({ ...c, series: c.series.filter((s) => s.products.length) }));
export const minPrice = (list: Product[]) => { const n = list.map((p) => p.price).filter((x) => x > 0); return n.length ? Math.min(...n) : 0; };
export const fetchedAt: string = (raw as any).fetchedAt ?? '';

export function byPrice(a: Product, b: Product) {
  return productOrder(a, b);
}

/** Порядок за замовчуванням: основні товари перед аксесуарами, з ціною перед «уточнюйте», далі дешевші. */
export function productOrder(a: Product, b: Product) {
  return Number(isAccessory(a.name)) - Number(isAccessory(b.name))
    || Number(a.price <= 0) - Number(b.price <= 0)
    || a.price - b.price;
}
