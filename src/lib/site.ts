import { MAIL, CHAT, RATE, SITE as CONFIG, WARRANTY } from '../data/config.mjs';
export { WARRANTY };

/** Дані бізнесу з src/data/config.mjs плюс адреса поштового сервісу і курс. */
export const SITE = { ...CONFIG, mail: MAIL, chat: CHAT, rate: RATE };

/** Індексація лише на основному домені: копія на github.io не має конкурувати з сайтом. */
export const INDEXABLE = new URL(import.meta.env.SITE).hostname.replace(/^www\./, '') === CONFIG.domain;

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Шлях з урахуванням base (на GitHub Pages сайт живе під /назва-репозиторію/). */
export function url(path = '/'): string {
  if (/^(https?:|mailto:|tel:|#)/.test(path)) return path;
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${BASE}${p}`;
}

export function priceUah(usd: number): number {
  return Math.round(usd * SITE.rate);
}

export function formatUah(n: number): string {
  return new Intl.NumberFormat('uk-UA').format(n) + ' грн';
}

/** JSON для <script type="application/ld+json">: "<" екранується, щоб дані з API не могли закрити тег. */
export function jsonLdSafe(o: unknown): string {
  return JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/** Ціна для показу: товари без ціни в API (0) показуються як «Ціну уточнюйте». */
export const NO_PRICE = 'Ціну уточнюйте';
export function priceLabel(n: number): string {
  return n > 0 ? formatUah(n) : NO_PRICE;
}

/** Аксесуари (модулі, комплекти) показуються після основних товарів. */
export function isAccessory(name: string): boolean {
  return /аксесуар|комплект|модуль/i.test(name);
}

/** "1 модель", "3 моделі", "5 моделей" (з числом). */
export function modelsLabel(n: number): string {
  const d = n % 10, h = n % 100;
  const w = d === 1 && h !== 11 ? 'модель' : d >= 2 && d <= 4 && (h < 12 || h > 14) ? 'моделі' : 'моделей';
  return `${n} ${w}`;
}

/** Найдовший варіант заголовка, що вміщається в видачу Google (65 символів). Варіанти від найповнішого. */
export function fitTitle(...variants: string[]): string {
  return variants.find((v) => v.length <= 65) ?? variants[variants.length - 1];
}
/** Стала адреса організації в розмітці: усі сторінки посилаються на один об'єкт. */
export const orgId = (site: URL | undefined) => `${new URL(url('/'), site).href}#org`;
