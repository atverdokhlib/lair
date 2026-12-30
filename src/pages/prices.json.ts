// Поточні ціни в грн за кодом товару зі знімка каталогу. Поштовий сервіс (mailer/, PRICES_FILE) позначає в листі ціни, що відрізняються від сайту.
import { products } from '../lib/catalog';
import { SITE } from '../data/config.mjs';

export function GET() {
  const items: Record<string, number> = {};
  for (const p of products) if (p.code > 0) items[String(p.code)] = p.price > 0 ? p.price : 0;
  return new Response(JSON.stringify({ install: 0, items, contact: { phone: SITE.phones[0].label, email: SITE.email } }), { headers: { 'Content-Type': 'application/json' } });
}
