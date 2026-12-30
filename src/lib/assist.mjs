// Довідковий режим помічника: відповіді лише з даних сайту, без AI. Працює, коли сервіс chat/ не підключено або недоступний.
import { needKw, pickSize } from './advise.mjs';

const uah = (n) => (n > 0 ? `${new Intl.NumberFormat('uk-UA').format(n).replace(/[\u00a0\u202f]/g, ' ')} грн` : 'ціну уточнюйте');
const CYR = { е: 'e', р: 'p', о: '0', а: 'a', ф: 'f', п: 'p', o: '0' };
const line = (p) => `${p.name}: ${uah(p.price)}`;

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

  if (/холодильн|камер|склад|овоч|фрукт|м'яс|квіт|льох|погріб|eco-?cool|еко-?кул|ккб|агрегат/.test(t)) {
    return { text: 'Для холодильних камер є агрегати ECO-COOL: Single з одним потоком повітря, Dual Discharge з двома і ККБ без випарника. Вони тримають від 0 до +25 °C усередині й працюють надворі від -30 °C. Потужність від 9000 до 24000 BTU, ціна за запитом.', links: [{ label: 'Агрегати ECO-COOL', url: P.cold }, { label: 'Калькулятор камери', url: P.calc }, { label: 'Запитати ціну', url: P.order }] };
  }
  if (/конденсат|випаровувач|капа|dis25/.test(t)) {
    const p = kb.products.find((x) => x.cat === 'vyparnyky-kondensatu');
    return { text: `Випаровувач ${line(p)}. Збирає воду з кондиціонера 7000-12000 BTU і випаровує до 2,8 л на годину. Якщо вода капає з внутрішнього блоку, це несправність дренажу: зверніться в сервіс.`, links: [{ label: 'Докладніше', url: p.url }] };
  }

  const area = t.match(/(\d{1,3}(?:[.,]\d)?)\s*(?:м2|м²|м\.?\s?кв|кв|метр|м(?![\p{L}]))/u) ?? (/площ|кімнат|спальн|вітальн|офіс|кухн|підбер|порад/.test(t) ? t.match(/(?<![-\p{L}\d])(\d{2,3})(?!\d)/u) : null);
  if (area) {
    const a = Number(area[1].replace(',', '.'));
    if (a >= 5 && a <= 300) {
      const sunny = /сонц|сонячн|південн|панорам/.test(t);
      const kw = needKw({ area: a, sunny });
      const size = pickSize(kw);
      const head = `Для ${String(a).replace('.', ',')} м²${sunny ? ' на сонячній стороні' : ''} потрібно приблизно ${kw.toFixed(1).replace('.', ',')} кВт.`;
      if (!size) return { text: `${head} Одного настінного блока замало: потрібні два або індивідуальний розрахунок.`, links: [{ label: 'Замовити розрахунок', url: P.order }] };
      const list = kb.products.filter((p) => p.cat === 'kondytsionery' && p.size === size.size);
      return { text: `${head} Підійде типорозмір ${size.size}:\n${list.map(line).join('\n')}`, links: [...list.map((p) => ({ label: p.name, url: p.url })), { label: 'Уточнити розрахунок', url: P.sizing }] };
    }
  }

  if (/різниц|відрізня|порівня|краще|lito|master|літо(?!м)|мастер|серії/.test(t)) return { text: 'Потужність, шум і ефективність серій однакові. У Lito є Wi-Fi, холодна плазма і два пульти, у Master є іонізатор повітря і нижча ціна.', links: [{ label: 'Lito Inverter', url: P.lito }, { label: 'Master Inverter', url: P.master }] };
  if (/гаранті/.test(t)) return { text: `${kb.warranty.map((x) => `${x.title}: ${x.term}`).join('\n')}\nГарантія діє за умови щорічного обслуговування з відміткою в талоні.`, links: [{ label: 'Умови гарантії', url: P.warranty }] };
  if (/помилк|не працю|не холод|не грі|зламав|ремонт|сервіс|несправн|код/.test(t)) return { text: `Якщо на дисплеї є код, напишіть його сюди, наприклад F6. Якщо коду немає, перевірте живлення, фільтр і батарейки в пульті. Сервіс: ${kb.contact.phone}.`, links: [{ label: 'Коди помилок', url: P.errors }, { label: 'Що перевірити самому', url: P.care }, { label: 'Викликати сервіс', url: `${P.order}?topic=service` }] };
  const city = kb.dealers.find((d) => t.includes(d.city.toLowerCase().slice(0, -1)) || (d.city === 'Львів' && /львов/.test(t)) || (d.city === 'Мукачево' && /мукач/.test(t)));
  if (city) return { text: `${city.city}: ${city.text}`, links: [{ label: 'Усі партнери', url: P.dealers }] };
  if (/де купит|купит|магазин|дилер|партнер|адрес/.test(t)) return { text: kb.dealers.map((d) => `${d.city}: ${d.text}`).join('\n'), links: [{ label: 'Де купити', url: P.dealers }, { label: 'Залишити заявку', url: P.order }] };
  if (/цін|кошту|варт|скільки|почім|дешев/.test(t)) return { text: `Спліт-системи LAir:\n${kb.products.filter((p) => p.cat === 'kondytsionery').map(line).join('\n')}\nМонтаж менеджер рахує окремо.`, links: [{ label: 'Кондиціонери', url: P.ac }, { label: 'Залишити заявку', url: P.order }] };
  if (/взимку|зим|обігр|опал|тепл|мороз/.test(t)) return { text: 'Master і Lito обігрівають за температури надворі від -15 до +24 °C. Для сильніших морозів потрібне інше джерело тепла.', links: [{ label: 'Кондиціонери', url: P.ac }] };
  if (/wi-?fi|вай-?фай|телефон.*керу|застосун/.test(t)) return { text: 'Модуль Wi-Fi є в серії Lito Inverter.', links: [{ label: 'Lito Inverter', url: P.lito }] };
  if (/фільтр|почист|чистк|догля|запах/.test(t)) return { text: 'Знеструмте кондиціонер на 5 хвилин, промийте фільтр мильною водою до 40 °C і висушіть на повітрі. Якщо запах різкий, вимкніть техніку і зверніться в сервіс.', links: [{ label: 'Догляд за кондиціонером', url: P.care }] };
  if (/фреон|r32|r410|холодоагент/.test(t)) return { text: 'Master і Lito працюють на R32, агрегати ECO-COOL на R410A.', links: [{ label: 'Про R32', url: P.r32 }] };
  if (/інструкц|паспорт|pdf/.test(t)) {
    const seen = new Map(kb.products.filter((p) => p.pdf).map((p) => [p.pdf, p.name.replace(/ (AIR|S\d|DD\d).*/, '')]));
    return { text: 'Інструкції в PDF:', links: [...seen].map(([url, label]) => ({ label, url })) };
  }
  if (/контакт|телефон|подзвон|зв'яз|менеджер|оператор|людин|монтаж|встанов|достав/.test(t)) return { text: `Телефон: ${kb.contact.phone}\nПошта: ${kb.contact.email}\nАдреса: ${kb.contact.address}\nУмови монтажу й доставки підкаже менеджер.`, links: [{ label: 'Залишити заявку', url: P.order }, { label: 'Контакти', url: P.contacts }] };
  if (/^(привіт|вітаю|добр|hi|hello)/.test(t)) return { text: 'Вітаю! Напишіть площу кімнати, код помилки або модель.', links: [] };
  return { text: `На це питання я не маю точної відповіді. Можу підібрати модель за площею, пояснити код помилки, назвати ціну чи умови гарантії. Або зателефонуйте: ${kb.contact.phone}.`, links: [{ label: 'Залишити заявку', url: P.order }] };
}
