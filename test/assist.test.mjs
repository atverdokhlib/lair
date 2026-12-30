// Довідковий режим помічника і підбір потужності. Запускати після npm run build (потрібен dist/assistant.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answer } from '../src/lib/assist.mjs';
import { needKw, pickSize } from '../src/lib/advise.mjs';

const kb = JSON.parse(readFileSync(new URL('../dist/assistant.json', import.meta.url), 'utf8'));
const cases = [
  ['Кімната 20 м²', /типорозмір 09/], ['підбери кондиціонер на 32 кв м', /типорозмір 12/], ['спальня 16', /типорозмір 09/],
  ['вітальня 40 метрів сонячна', /типорозмір 18/], ['зал 200 м2', /індивідуальний/],
  ['Помилка F6', /^F6: Немає зв'язку/], ['горить Р4', /^P4:/], ['що таке E0?', /^E0:/], ['код ео', /^E0:/], ['показує l1', /^L1:/],
  ['Яка гарантія?', /2 роки/], ['Чим Lito відрізняється від Master?', /Wi-Fi/], ['скільки коштує кондиціонер', /17 860 грн/],
  ['ціна AIR-L12ILI', /20 210 грн/], ['характеристики S3.1k', /12000 BTU/], ['lair dis25v1', /3 500 грн/],
  ['де купити в Мукачеві', /Зелена, 37/], ['є дилер у вінниці?', /ТН-Клімат/], ['охолодити склад з овочами', /ECO-COOL/],
  ['чи гріє взимку', /-15/], ['який фреон', /R32/], ['є wifi?', /Lito/], ['ваш телефон', /\+380 73/], ['де інструкція', /PDF/],
  ['не холодить', /код/], ['привіт', /Вітаю/], ['розкажи анекдот', /не маю точної відповіді/],
];
for (const [q, re] of cases) test(q, () => assert.match(answer(q, kb).text, re));

test('типорозмір 24: ціна лише там, де вона є', () => {
  const t = answer('кімната 65 м²', kb).text;
  assert.match(t, /Lito Inverter AIR-L24ILI: 40 655 грн/);
  assert.match(t, /Master Inverter AIR-L24IMR: ціну уточнюйте/);
});
test('формула підбору', () => {
  assert.equal(needKw({ area: 20 }), 2);
  assert.equal(needKw({ area: 28, sunny: true, people: 4, devices: 1 }), 3.72);
  assert.equal(needKw({ area: 27, height: 3 }), 3);
  assert.equal(pickSize(2.5).size, '09'); assert.equal(pickSize(2.51).size, '12'); assert.equal(pickSize(7.2), null);
});
