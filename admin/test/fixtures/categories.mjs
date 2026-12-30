// Структура каталогу: розділи і серії. Товари лежать у файлах:
//   src/data/catalog.json      розділи без поля local: categories[розділ][серія або _all] = [товари], ціна priceUsd (x курс) або priceUah
//   src/data/local-items.json  розділ з local: 'local-items': items = [{ series, ... }], ціна в грн (priceUah)
// Поля розділу: slug (адреса), noun (слово перед назвою моделі), title, short, image (шлях у public/),
// description (для SEO і картки розділу), series (необов'язково), legacy (стара адреса для редиректу, необов'язково).
// Товари редагує адмінка (docs/ADMIN.md) або вручну в JSON. Нові розділи і серії додаються тут.

export const categories = [
  {
    slug: 'kategoriia-a',
    noun: 'Товар',
    title: 'Категорія А',
    short: 'Категорія А',
    image: '/img/site/category-a.svg',
    description: 'Опис категорії для пошуковиків і картки розділу: що це за товари, для кого, головні переваги. 1-2 речення.',
    series: [
      { slug: 'seriia-1', title: 'Стандарт' },
      { slug: 'seriia-2', title: 'Преміум' },
    ],
  },
  {
    slug: 'kategoriia-b',
    noun: 'Товар',
    title: 'Категорія Б',
    short: 'Категорія Б',
    image: '/img/site/category-b.svg',
    description: 'Розділ без серій: усі товари одним списком (у catalog.json ключ _all).',
  },
  {
    slug: 'kategoriia-v',
    noun: 'Товар',
    title: 'Категорія В',
    short: 'Категорія В',
    image: '/img/site/category-c.svg',
    description: 'Розділ з цінами в гривнях із файлу local-items.json (як прайс постачальника в грн).',
    local: 'local-items',
    series: [
      { slug: 'bazovi', title: 'Базові' },
      { slug: 'pro', title: 'Pro' },
    ],
  },
];

const TR = { а:'a',б:'b',в:'v',г:'h',ґ:'g',д:'d',е:'e',є:'ie',ж:'zh',з:'z',и:'y',і:'i',ї:'i',й:'i',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ь:'',ю:'iu',я:'ia',ы:'y',э:'e',ё:'e','\'':'','’':'' };
// Латинські двійники кириличних літер у кодах моделей (СН, ІС тощо).
const LOOKALIKE = { 'С':'C','Н':'H','І':'I','А':'A','В':'B','Е':'E','К':'K','М':'M','О':'O','Р':'P','Т':'T','Х':'X' };

/** URL-slug з назви моделі: транслітерація + латиниця. */
export function slugify(s) {
  return String(s)
    .replace(/([A-Z0-9-])([СНІАВЕКМОРТХ]+)|([СНІАВЕКМОРТХ]+)(?=[A-Z0-9-])/g, (m) => m.replace(/[СНІАВЕКМОРТХ]/g, (c) => LOOKALIKE[c]))
    .toLowerCase()
    .replace(/[а-яіїєґё'’]/g, (c) => TR[c] ?? '')
    .replace(/\(wi-fi\)|wi-fi/gi, ' wifi ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
