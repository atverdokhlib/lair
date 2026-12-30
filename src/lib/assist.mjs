// Довідковий режим помічника: відповіді лише з даних сайту, без AI. Працює, коли сервіс chat/ не підключено або недоступний.
import { needKw, pickSize } from './advise.mjs';

const uah = (n) => (n > 0 ? `${new Intl.NumberFormat('uk-UA').format(n).replace(/[\u00a0\u202f]/g, ' ')} грн` : 'ціну уточнюйте');
const CYR = { е: 'e', р: 'p', о: '0', а: 'a', ф: 'f', п: 'p', o: '0' };
const line = (p) => `${p.name}: ${uah(p.price)}`;
/** Слово починається з одного з коренів: «склад» не має спрацьовувати на «складно», «варт» на «квартира». */
const word = (stems) => new RegExp(`(?<!\\p{L})(?:${stems})`, 'u');
const dec = (s) => Number(String(s).replace(',', '.'));

/** Площа і висота стелі з питання. Метри стелі й траси не вважаємо площею. */
export function roomOf(t) {
  let area = null, height, exact = false;
  const sides = t.match(/(?<![\d.,])(\d{1,2}(?:[.,]\d+)?)\s*(?:м\s*)?(?:x|х|×|\*|на)\s*(\d{1,2}(?:[.,]\d+)?)(?![\d²])/u);
  for (const m of t.matchAll(/(?<![\d.,])(\d{1,3}(?:[.,]\d+)?)\s*(м2|м²|м\.?\s?кв|кв|метр|м(?![\p{L}\d]))\p{L}*/gu)) {
    const n = dec(m[1]), square = /2|²|кв/.test(m[0].slice(m[1].length)), before = t.slice(0, m.index).split(/[,;.!?]\s|\d/).pop();
    if (!square && /(стел|висот)/u.test(before)) { if (n >= 2 && n <= 6) height = n; continue; }
    if (!square && /(трас|труб|довж|кабел|відстан|поверх|фасад)/u.test(before)) continue;
    if (square) { area = n; exact = true; } else if (area == null) area = n;
  }
  const h = t.match(/(?:стел|висот)\p{L}*\s*(\d(?:[.,]\d+)?)(?!\d)/u);
  if (!height && h && dec(h[1]) >= 2 && dec(h[1]) <= 6) height = dec(h[1]);
  if (sides && !exact) area = Math.round(dec(sides[1]) * dec(sides[2]) * 10) / 10;
  if (area == null && word('площ|кімнат|спальн|вітальн|офіс|кухн|дитяч|квартир|студі|підб[еі]р|порад').test(t)) {
    const m = t.match(/(?<![-\p{L}\d.,])(\d{2,3})(?![\d.,]*\d)(?!\s*(?:грн|тис|рок|°|градус))/u);
    if (m) area = Number(m[1]);
  }
  return { area, height };
}

/**
 * @param {string} text питання відвідувача
 * @param {any} kb вміст /assistant.json
 * @returns {{ text: string, links: { label: string, url: string }[] }}
 */
export function answer(text, kb) {
  const t = text.toLowerCase().replace(/[’`]/g, "'").trim();
  const P = kb.pages;
  const byCode = new Map(kb.errors.map((e) => [e.code.toLowerCase(), e]));

  // Код помилки: E4, Р4 кирилицею, «помилка f6»
  for (const m of t.matchAll(/(?<![\p{L}\d-])([a-zефрап])\s?-?([\da-zеофа])(?![\p{L}\d])/gu)) {
    const raw = (m[1] + m[2]);
    const code = [...raw].map((c, i) => (i === 1 && /[оo]/.test(c) ? '0' : CYR[c] && c !== 'o' ? CYR[c] : c)).join('');
    const e = byCode.get(code);
    if (e) return { text: `${e.code}: ${e.title}.\n${e.cause}\nЩо робити: ${e.user}`, links: [{ label: 'Усі коди помилок', url: P.errors }, { label: 'Викликати сервіс', url: `${P.order}?topic=service` }] };
  }

  // Модель у запиті: AIR-L12ILI, S3.1k, DIS25V1
  const flat = (s) => s.toLowerCase().replace(/[\s\-_.]/g, '');
  const q = flat(t);
  const model = kb.products.find((p) => { const last = flat(p.name.split(' ').pop()); return last.length >= 4 && !/^\d+$/.test(last) && q.includes(last); });
  if (model) return { text: `${line(model)}.\n${model.card}.`, links: [{ label: 'Характеристики', url: model.url }, { label: 'Замовити', url: `${P.order}?model=${model.url.split('/').at(-2)}` }] };

  const wantsPrice = word('цін|кошту|вартіст|вартує|скільки|почім|дешев|прайс').test(t);
  const energy = word('спожива|енергоспож|енергоефект|економн|електроенерг|електрик').test(t);
  // «Скільки коштує Lito 12»: ціна серії або одного типорозміру, а не порівняння серій
  const series = word('lito|літо(?!м)').test(t) ? 'lito-inverter' : word('master|мастер|майстер').test(t) ? 'master-inverter' : null;
  const sizeAsked = t.match(/(?<![\d.,])(0?9|12|18|24)(?!\s*(?:м|кв|\d|[.,]\d))/u)?.[1]?.padStart(2, '0');
  if (series && (wantsPrice || sizeAsked) && !energy && !word('різниц|відрізня|порівня').test(t)) {
    const all = kb.products.filter((p) => p.series === series);
    const list = all.filter((p) => p.size === sizeAsked);
    const show = list.length ? list : all;
    if (show.length) return { text: `${show.map(line).join('\n')}${show.length === 1 ? `\n${show[0].card}.` : ''}\nМонтаж менеджер рахує окремо.`, links: [...show.slice(0, 2).map((p) => ({ label: p.name, url: p.url })), { label: 'Залишити заявку', url: P.order }] };
  }

  const phone = kb.contact.phone;
  // Морозильна камера: нижче 0 °C агрегати ECO-COOL не працюють
  const minus = /(?:[-−]|мінус\s?)\s?\d/.test(t) && !word('надвор|зовні|вулиц|мороз(?!иль|ив)').test(t) && word('камер|склад|холодильн|агрегат|eco|ккб|зберіга').test(t);
  if (minus || word('морозильн|морозив|заморо|шокфр|шоков').test(t)) return { text: `Для морозильної камери ECO-COOL не підходить: агрегати тримають від 0 до +25 °C усередині. Опишіть камеру і потрібну температуру в заявці або зателефонуйте: ${phone}. Менеджер підкаже, що можна запропонувати.`, links: [{ label: 'Залишити заявку', url: P.order }, { label: 'Агрегати ECO-COOL', url: P.cold }] };
  if (wantsPrice && word('монтаж|встанов|установ|демонтаж|доставк').test(t)) return { text: `Цін на монтаж і доставку на сайті немає: менеджер рахує їх під ваш об'єкт. Підготуйте місто, модель або площу, поверх і приблизну відстань між блоками. Телефон: ${phone}.`, links: [{ label: 'Залишити заявку', url: P.order }] };
  if (word('тече|течуть|потекл|потік(?!\\p{L})|протік|підтік').test(t)) return { text: `Якщо вода тече з внутрішнього блоку, вимкніть кондиціонер і зверніться в сервіс: найчастіше забито або порушено дренаж. Вода із зовнішнього блоку під час охолодження це звичайний конденсат, його можна відвести або випарувати. Сервіс: ${phone}.`, links: [{ label: 'Викликати сервіс', url: `${P.order}?topic=service` }, { label: 'Випаровувач конденсату', url: P.evaporator }] };

  if (word("холодильн|камер|склад(?:у|і|ом|и|ів|ах|ськ\\p{L}*)?(?!\\p{L})|овоч|фрукт|м'яс|квіт(?:и|ів|ка|ок|ами|ах|ков\\p{L}*)(?!\\p{L})|льох|погріб|eco-?cool|еко-?кул|ккб(?!\\p{L})|агрегат").test(t)) {
    return { text: 'Для холодильних камер є агрегати ECO-COOL: Single з одним потоком повітря, Dual Discharge з двома і ККБ без випарника. Вони тримають від 0 до +25 °C усередині й працюють надворі від -30 °C. Потужність від 9000 до 24000 BTU, ціна за запитом.', links: [{ label: 'Агрегати ECO-COOL', url: P.cold }, { label: 'Калькулятор камери', url: P.calc }, { label: 'Запитати ціну', url: P.order }] };
  }
  if (word('конденсат|випаровувач|капа[єюлт]|dis25').test(t)) {
    const p = kb.products.find((x) => x.cat === 'vyparnyky-kondensatu');
    const leak = 'Якщо вода капає з внутрішнього блоку, це несправність дренажу: зверніться в сервіс.';
    if (!p) return { text: leak, links: [{ label: 'Викликати сервіс', url: `${P.order}?topic=service` }] };
    return { text: `Випаровувач ${line(p)}. Збирає воду з кондиціонера 7000-12000 BTU і випаровує до 2,8 л на годину. ${leak}`, links: [{ label: 'Докладніше', url: p.url }] };
  }

  const { area: a, height } = roomOf(t);
  if (a != null) {
    if (a >= 5 && a <= 300) {
      const sunny = word('сонц|соняч|півден|панорам').test(t);
      const kw = needKw({ area: a, sunny, height });
      const size = pickSize(kw);
      const head = `Для ${String(a).replace('.', ',')} м²${sunny ? ' на сонячній стороні' : ''}${height ? ` зі стелею ${String(height).replace('.', ',')} м` : ''} потрібно приблизно ${kw.toFixed(1).replace('.', ',')} кВт.`;
      const list = size ? kb.products.filter((p) => p.cat === 'kondytsionery' && p.size === size.size) : [];
      if (size && !list.length) return { text: `${head} Моделі цього розміру підкаже менеджер: ${kb.contact.phone}.`, links: [{ label: 'Залишити заявку', url: P.order }] };
      if (!size) return { text: `${head} Одного настінного блока замало: потрібні два або індивідуальний розрахунок.`, links: [{ label: 'Замовити розрахунок', url: P.order }] };
      return { text: `${head} Підійде типорозмір ${size.size}:\n${list.map(line).join('\n')}`, links: [...list.map((p) => ({ label: p.name, url: p.url })), { label: 'Уточнити розрахунок', url: P.sizing }] };
    }
  }

  if (word('тих(?:ий|а|е|і|ого|ому|ої|ше|іший|о)(?!\\p{L})|найтих|шум|гучн|децибел').test(t)) {
    const list = kb.products.filter((p) => p.cat === 'kondytsionery').map((p) => ({ p, db: Number(p.card.match(/Шум, від: (\d+)/)?.[1]) })).filter((x) => x.db);
    const min = Math.min(...list.map((x) => x.db));
    if (list.length) return { text: `Найтихіші моделі, рівень шуму внутрішнього блоку від ${min} дБ:\n${list.filter((x) => x.db === min).map((x) => line(x.p)).join('\n')}\nНапишіть площу кімнати, і я підберу розмір.`, links: [{ label: 'Кондиціонери', url: P.ac }, { label: 'Підбір за площею', url: P.sizing }] };
  }
  if (energy) return { text: 'Споживання залежить від розміру моделі: менша споживає менше, але замала для кімнати працює на межі. У Master і Lito однакового розміру потужність та ефективність однакові. Точні ват-години є в характеристиках кожної моделі.', links: [{ label: 'Кондиціонери', url: P.ac }, { label: 'Підбір за площею', url: P.sizing }] };
  if (word('графік|вихідн|субот|неділ|годин\\p{L}* робот|працюєте|відкрит|зачинен').test(t)) return { text: `Графіка роботи на сайті немає, уточніть його за телефоном ${phone}. Заявку можна залишити будь-коли.`, links: [{ label: 'Залишити заявку', url: P.order }, { label: 'Контакти', url: P.contacts }] };
  if (word('розстроч|кредит|частинам|оплат').test(t)) return { text: `Умови оплати підкаже менеджер: ${phone}.`, links: [{ label: 'Залишити заявку', url: P.order }] };
  if (/^(дякую|спасибі|дяка)/.test(t)) return { text: 'Будь ласка! Якщо з\'явиться ще питання, пишіть.', links: [] };

  if ((series || word('різниц|відрізня|порівня|краще|серії|серія').test(t))) return { text: 'Потужність, шум і ефективність серій однакові. У Lito є Wi-Fi, холодна плазма і два пульти, у Master є іонізатор повітря і нижча ціна.', links: [{ label: 'Lito Inverter', url: P.lito }, { label: 'Master Inverter', url: P.master }] };
  if (word('гаранті').test(t)) return { text: `${kb.warranty.map((x) => `${x.title}: ${x.term}`).join('\n')}\nГарантія діє за умови щорічного обслуговування з відміткою в талоні.`, links: [{ label: 'Умови гарантії', url: P.warranty }] };
  if (word('помилк|не працю|не холод|не грі|не вмика|зламав|ремонт|сервіс|несправн|код(?!\\p{L})|коди|коду').test(t)) return { text: `Якщо на дисплеї є код, напишіть його сюди, наприклад F6. Якщо коду немає, перевірте живлення, фільтр і батарейки в пульті. Сервіс: ${kb.contact.phone}.`, links: [{ label: 'Коди помилок', url: P.errors }, { label: 'Що перевірити самому', url: P.care }, { label: 'Викликати сервіс', url: `${P.order}?topic=service` }] };
  const city = kb.dealers.find((d) => t.includes(d.city.toLowerCase().slice(0, -1)) || (d.city === 'Львів' && /львов/.test(t)) || (d.city === 'Мукачево' && /мукач/.test(t)));
  if (city) return { text: `${city.city}: ${city.text}`, links: [{ label: 'Усі партнери', url: P.dealers }] };
  if (word('купит|магазин|дилер|партнер|адрес').test(t)) return { text: kb.dealers.map((d) => `${d.city}: ${d.text}`).join('\n'), links: [{ label: 'Де купити', url: P.dealers }, { label: 'Залишити заявку', url: P.order }] };
  if (wantsPrice) return { text: `Спліт-системи LAir:\n${kb.products.filter((p) => p.cat === 'kondytsionery').map(line).join('\n')}\nМонтаж менеджер рахує окремо.`, links: [{ label: 'Кондиціонери', url: P.ac }, { label: 'Залишити заявку', url: P.order }] };
  if (word('взимку|зим|обігр|опал|тепл|мороз|гріє|гріти').test(t)) return { text: 'Master і Lito обігрівають за температури надворі від -15 до +24 °C. Для сильніших морозів потрібне інше джерело тепла.', links: [{ label: 'Кондиціонери', url: P.ac }] };
  if (/wi-?fi|вай-?фай|телефон.*керу|застосун/.test(t)) return { text: 'Модуль Wi-Fi є в серії Lito Inverter.', links: [{ label: 'Lito Inverter', url: P.lito }] };
  if (word('фільтр|почист|чист|промит|догля|запах|тхне').test(t)) return { text: 'Знеструмте кондиціонер на 5 хвилин, промийте фільтр мильною водою до 40 °C і висушіть на повітрі. Якщо запах різкий, вимкніть техніку і зверніться в сервіс.', links: [{ label: 'Догляд за кондиціонером', url: P.care }] };
  if (/фреон|r32|r410|холодоагент/.test(t)) return { text: 'Master і Lito працюють на R32, агрегати ECO-COOL на R410A.', links: [{ label: 'Про R32', url: P.r32 }] };
  if (word('інструкц|паспорт|pdf').test(t)) {
    const seen = new Map(kb.products.filter((p) => p.pdf).map((p) => [p.pdf, p.name.replace(/ (AIR|S\d|DD\d).*/, '')]));
    return { text: 'Інструкції в PDF:', links: [...seen].map(([url, label]) => ({ label, url })) };
  }
  if (word("контакт|телефон|подзвон|передзвон|зв'яз|менеджер|оператор|жив\\p{L}+ людин|монтаж|встанов|достав").test(t)) return { text: `Телефон: ${kb.contact.phone}\nПошта: ${kb.contact.email}\nАдреса: ${kb.contact.address}\nУмови монтажу й доставки підкаже менеджер.`, links: [{ label: 'Залишити заявку', url: P.order }, { label: 'Контакти', url: P.contacts }] };
  if (/^(привіт|вітаю|добр|hi|hello)/.test(t)) return { text: 'Вітаю! Напишіть площу кімнати, код помилки або модель.', links: [] };
  return { text: `На це питання я не маю точної відповіді. Можу підібрати модель за площею, пояснити код помилки, назвати ціну чи умови гарантії. Або зателефонуйте: ${kb.contact.phone}.`, links: [{ label: 'Залишити заявку', url: P.order }] };
}
