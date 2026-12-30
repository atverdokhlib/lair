// Довідковий режим помічника і підбір потужності. Відповіді перевіряємо на знімку довідника (fixtures), щоб ціна
// чи прихований в адмінці товар не зупиняли публікацію. Наприкінці ті самі питання ставимо справжньому dist/assistant.json: він не має падати.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer } from '../src/lib/assist.mjs';
import { cardOf, sizeOf } from '../src/data/items.mjs';
import { needKw, pickSize } from '../src/lib/advise.mjs';

const kb = JSON.parse(readFileSync(new URL('./fixtures/assistant.json', import.meta.url), 'utf8'));
const price = (name) => { const p = kb.products.find((x) => x.name.endsWith(name)); return p.price > 0 ? new RegExp(`${name}: ${new Intl.NumberFormat('uk-UA').format(p.price).replace(/[\u00a0\u202f]/g, ' ')} грн`) : new RegExp(`${name}: ціну уточнюйте`); };
const cases = [
  ['Кімната 20 м²', /типорозмір 09/], ['підбери кондиціонер на 32 кв м', /типорозмір 12/], ['спальня 16', /типорозмір 09/],
  ['вітальня 40 метрів сонячна', /типорозмір 18/], ['зал 200 м2', /індивідуальний/],
  ['Помилка F6', /^F6: Немає зв'язку/], ['горить Р4', /^P4:/], ['що таке E0?', /^E0:/], ['код ео', /^E0:/], ['показує l1', /^L1:/],
  ['Яка гарантія?', /2 роки/], ['Чим Lito відрізняється від Master?', /Wi-Fi/], ['скільки коштує кондиціонер', price('AIR-L09IMR')],
  ['ціна AIR-L12ILI', price('AIR-L12ILI')], ['характеристики S3.1k', /12000 BTU/], ['lair dis25v1', price('LAIR-DIS25V1')],
  ['де купити в Мукачеві', /Зелена, 37/], ['є дилер у вінниці?', /ТН-Клімат/], ['охолодити склад з овочами', /ECO-COOL/],
  ['чи гріє взимку', /-15/], ['який фреон', /R32/], ['є wifi?', /Lito/], ['ваш телефон', /\+380 73/], ['де інструкція', /PDF/],
  ['не холодить', /код/], ['привіт', /Вітаю/],
  ['Скільки коштує Lito 12?', price('AIR-L12ILI')], ['ціна мастер 9', price('AIR-L09IMR')], ['скільки коштує master', price('AIR-L12IMR')],
  ['Це складно встановити?', /Телефон/], ['Стеля 3 м, кімната 25 м²', /Для 25 м² зі стелею 3 м .*2,8 кВт/], ['кімната 25 м² зі стелею 3,2 м', /Для 25 м² зі стелею 3,2 м/],
  ['траса 5 метрів, спальня 18 м2', /Для 18 м²/], ['кімната 5х4 м', /Для 20 м²/], ['квартира на морі', /не маю точної/], ['монтаж у квітні', /Телефон/],
  ['чи є відшкодування', /не маю точної/], ['показує L5', /^L5:/], ['розкажи анекдот', /не маю точної відповіді/],
];
for (const [q, re] of cases) test(q, () => assert.match(answer(q, kb).text, re));

test('підбір показує обидві серії з цінами каталогу', () => {
  const t = answer('кімната 65 м²', kb).text;
  assert.match(t, price('AIR-L24ILI')); assert.match(t, price('AIR-L24IMR'));
});
test('без товарів у розділах помічник не падає', () => {
  const empty = { ...kb, products: [] };
  for (const q of ['капає конденсат', 'кімната 20 м²', 'скільки коштує Lito 12', 'ціни', 'інструкція']) assert.ok(answer(q, empty).text);
});
test('картка і типорозмір рахуються з характеристик', () => {
  const specs = [['Площа приміщення, орієнтовно', 'до 35 м²'], ['Потужність охолодження, Вт', '3500 (660-3700)'], ['Рівень шуму внутрішнього блоку, дБ(А)', '30/33']].map(([label, value]) => ({ label, value }));
  assert.deepEqual(cardOf(specs), [['Площа', 'до 35 м²'], ['Охолодження', '3,5 кВт'], ['Шум, від', '30 дБ']]);
  assert.equal(sizeOf(specs), '12');
  assert.equal(sizeOf([{ label: 'Потужність, BTU', value: '24000' }]), '24');
  assert.deepEqual(cardOf([{ label: 'Колір', value: 'білий' }]), [['Колір', 'білий']]);
});
test('формула підбору', () => {
  assert.equal(needKw({ area: 20 }), 2);
  assert.equal(needKw({ area: 28, sunny: true, people: 4, devices: 1 }), 3.72);
  assert.equal(needKw({ area: 27, height: 3 }), 3);
  assert.equal(pickSize(2.5).size, '09'); assert.equal(pickSize(2.51).size, '12'); assert.equal(pickSize(7.2), null);
});
test('на поточних даних сайту помічник відповідає на всі питання', () => {
  const live = JSON.parse(readFileSync(new URL('../dist/assistant.json', import.meta.url), 'utf8'));
  for (const [q] of cases) assert.ok(answer(q, live).text.length > 5, q);
});
