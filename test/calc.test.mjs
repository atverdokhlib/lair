// Формула калькулятора камери: public/calc/lair-calc.js, спільна для настільної і мобільної версій.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL(`../public/calc/${f}`, import.meta.url), 'utf8');
const ctx = vm.createContext({});
vm.runInContext(read('lair-calc.js'), ctx);
const K = ctx.LairCalc;
const near = (a, b, e = 0.005) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

const L = 4, W = 3, H = 2.5;
const panel = (mm) => [L * H, W * H, L * H, W * H, L * W, L * W].map((area, i) => ({ name: `п${i}`, area, layers: [{ k: 0.03, mm }] }));
const base = { tOut: 30, tIn: 4, surfaces: panel(80), products: [], doorOpenings: 0, doorSeconds: 0, doorArea: 2, lightingW: 0, people: 0, equipmentW: 0 };
const milk = { mass: 100, turn: 0.2, tInit: 20, hours: 4, cp: 3.9, freeze: -0.5, water: 0.87, cpFrozen: 1.8, respirationW: 0 };

test('тепловтрати камери з панелей 80 мм', () => {
  near(K.uValue({ layers: [{ k: 0.03, mm: 80 }] }), 0.3525);
  near(K.load(base).walls, 0.541); // 0,3525 * 59 м² * 26 °C
});
test('тепло продукту враховано один раз, за час охолодження', () => {
  const r = K.load({ ...base, products: [milk] });
  near(r.cooling, 100 * 0.2 * 3.9 * 16 / (4 * 3600));
  near(r.recommended, (r.walls + r.cooling) * 1.42);
  near(K.load({ ...base, products: [{ ...milk, hours: 48 }] }).cooling, 100 * 0.2 * 3.9 * 16 / 86400);
});
test('двері, люди, освітлення й обладнання', () => {
  const r = K.load({ ...base, doorOpenings: 20, doorSeconds: 30, people: 1, lightingW: 100, equipmentW: 200 });
  near(r.extra, 20 * 30 * 2 * 0.8 * 1.29 * 1.006 * 26 / 86400 + 0.35 + 0.3);
});
test('замерзання продукту додає приховану теплоту', () => {
  near(K.productEnergy(milk, -18), 20 * (3.9 * 20.5 + 0.87 * 334 + 1.8 * 17.5), 0.01);
});
test('без утеплення поверхня потрапляє в попередження', () => {
  const s = panel(80); s[1] = { name: 'Стіна 2', area: 7.5, layers: [{ k: 1.7, mm: 200 }] };
  assert.deepEqual([...K.uninsulated(s)], ['Стіна 2']);
  assert.equal(K.uninsulated(panel(80)).length, 0);
});
test('зовні холодніше: навантаження не від\'ємне', () => assert.equal(K.load({ ...base, tOut: 0 }).walls, 0));
test('обидві версії беруть формулу зі спільного файлу', () => {
  for (const f of ['L-Air_Calculator_v4.html', 'L-Air_iOS.html']) {
    const s = read(f);
    assert.match(s, /<script src="lair-calc\.js">/, f);
    assert.doesNotMatch(s, /doorLossFactor|numPeople \* 0\.3|getSafetyFactor/, f);
  }
});
