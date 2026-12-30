// Старі адреси WordPress виду /?page_id=3813 і /?p=4235. Використовують головна (скрипт) і nginx (deploy/nginx).
import { categories } from './categories.mjs';
export const legacyPages = {
  ...Object.fromEntries(categories.flatMap((c) => [
    ...(c.series ?? []).filter((s) => s.legacy).map((s) => [s.legacy, `/catalog/${c.slug}/${s.slug}/`]),
    ...(c.legacyCategory ? [[c.legacyCategory, `/catalog/${c.slug}/`]] : []),
  ])),
  3881: '/warranty/', 3832: '/warranty/', 4294: '/articles/', 4409: '/de-kupyty/',
  4235: '/articles/freon-r32/', 4239: '/articles/freon-r32/',
  2827: '/articles/rotornyi-kompresor/', 4248: '/articles/rotornyi-kompresor/',
  224: '/contacts/', 253: '/catalog/', 282: '/catalog/', 945: '/catalog/', 998: '/catalog/',
};
