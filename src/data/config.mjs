// ============================================================================
// ЄДИНЕ МІСЦЕ З ДАНИМИ БІЗНЕСУ. Назва, контакти, адреса, карта, аналітика, тексти головної.
// Точки продажу: dealers.mjs. Коди помилок: errors.mjs. Товари: catalog.json.
// ============================================================================
import settings from './settings.json' with { type: 'json' };
export const RATE = Number(settings.rate) || 42;

/** Ключ сайту для банерів (banners.json, поле sites). */
export const SITE_KEY = 'main';

const env = (k) => ((typeof process !== 'undefined' && process.env[k]) || '').replace(/\/$/, '');

export const SITE = {
  name: 'LAir',
  shortName: 'LAir',
  company: 'LAir',
  brand: 'LAir',
  domain: 'lair.ua',                   // лише на цьому домені сайт відкритий для індексації
  tagline: 'Кондиціонери LAir: інверторні спліт-системи та холодильні агрегати',
  description: 'Інверторні кондиціонери LAir Master і Lito, холодильні агрегати ECO-COOL, випаровувач конденсату. Ціни, характеристики, підбір за площею та сервіс.',
  about: 'Кліматична техніка LAir: інверторні кондиціонери для дому й офісу, холодильні агрегати ECO-COOL для камер зберігання, сервіс у Львові.',
  schemaType: 'Organization',

  city: 'Львів',
  street: 'вул. Данила Апостола, 7',
  postalCode: '79000',
  address: 'м. Львів, вул. Данила Апостола, 7',
  areaServed: 'Україна',
  mapEmbed: 'https://www.google.com/maps?q=' + encodeURIComponent('Львів, вул. Данила Апостола, 7') + '&z=16&output=embed',
  mapLink: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Львів, вул. Данила Апостола, 7'),

  phones: [{ label: '+380 73 981 4779', tel: '+380739814779', note: 'Продаж, сервіс і консультації' }],
  email: 'info@lair.com.ua',
  serviceEmail: 'servis@lair.com.ua',
  social: /** @type {{ label: string, url: string, icon?: string }[]} */ ([]),

  gaId: '',                                // Google Analytics 4, напр. G-XXXXXXX; порожньо = без аналітики

  logo: '/img/site/logo.png',
  logoSize: [390, 176],
  heroImage: '/img/site/hero.webp',
  heroSmall: '/img/site/hero-720.webp',    // та сама картинка завширшки 720 px для телефонів
  placeholder: '/img/site/no-photo.svg',

  benefits: [
    { icon: 'snow', title: 'Інверторні моделі', text: 'клас охолодження A++, фреон R32' },
    { icon: 'shield', title: 'Гарантія', text: '2 роки на спліт-системи' },
    { icon: 'wrench', title: 'Сервісний центр', text: 'Львів, вул. Данила Апостола, 7' },
    { icon: 'doc', title: 'Інструкції українською', text: 'для моделей Master, Lito та ECO-COOL' },
  ],
  searchPlaceholder: 'Пошук: модель, код помилки, тема',
};

/** Гарантія за розділами, з умов на сторінці /warranty/. */
export const WARRANTY = {
  kondytsionery: '2 роки',
  'kholodylni-ahrehaty': '1 рік',
  'vyparnyky-kondensatu': '1 рік',
};

// Поштовий сервіс (mailer/) і AI-помічник (chat/). На VPS deploy.sh задає /api/mail і /api/chat (той самий домен).
// Порожньо (наприклад, GitHub Pages без сервера): форма відкриває лист у пошті відвідувача,
// а помічник працює в довідковому режимі на даних сайту, без AI.
export const MAIL = env('MAIL_ENDPOINT');
export const CHAT = env('CHAT_ENDPOINT');

/** @type {string} */
export const ARTICLES_CANONICAL = '';
