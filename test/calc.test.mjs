// Розрахунок холодильної камери: src/lib/coldroom.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { K, coldLoad, monthlyKWh, pickUnit, productEnergy, uValue } from '../src/lib/coldroom.mjs';
import { goods, units, walls } from '../src/data/coldroom.mjs';

const near = (a, b, e = 0.005) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const milk = goods.find((g) => g.id === 'milk');
const base = { length: 4, width: 3, height: 2.5, tIn: 4, tOut: 30, wall: 'p80', good: 'milk', mass: 100, turn: 0.2, tGood: 20, hours: 4, doors: 10, people: 0 };

test('типова камера 30 м³: 1,2 кВт і один S2.0k, як у попередній версії', () => {
  const r = coldLoad(base);
  near(uValue(walls[0].layers), 0.3525);
  near(r.shell, 0.541); near(r.need, 1.217);
  assert.deepEqual([pickUnit(r.need, 'S').slug, pickUnit(r.need, 'S').count], ['eco-cool-s2-0k', 1]);
});
test('тепло продукту враховано один раз, за час охолодження', () => {
  const g = (o) => coldLoad({ ...base, ...o }).goods - 0.0024;
  near(g({}), 20 * 3.9 * 16 / (4 * 3600), 0.0005);
  near(g({ hours: 24 }), 20 * 3.9 * 16 / 86400, 0.0005);
});
test('двері, люди і світло', () => near(coldLoad({ ...base, people: 1 }).other, 10 * 30 * 2 * 0.8 * K.AIR * 26 / 86400 + 0.35 + 0.04));
test('замерзання додає приховану теплоту', () => near(productEnergy(milk, 20, 20, -18), 20 * (3.9 * 20.5 + 0.87 * 334 + 1.8 * 17.5), 0.01));
test('без утеплення потрібно більше', () => {
  assert.ok(coldLoad({ ...base, wall: 'brick' }).need > 2 * coldLoad(base).need);
  assert.ok(coldLoad({ ...base, floorBare: true }).need > coldLoad(base).need);
});
test('зовні холодніше: огородження не дає від\'ємного тепла', () => assert.equal(coldLoad({ ...base, tOut: 0 }).shell, 0));
test('підбір: найменше агрегатів, завелика камера без поради', () => {
  assert.deepEqual([pickUnit(3.05, 'S').slug, pickUnit(3.05, 'S').count], ['eco-cool-s4-1k', 1]);
  assert.deepEqual([pickUnit(6, 'S').slug, pickUnit(6, 'S').count], ['eco-cool-s4-1k', 2]);
  assert.equal(pickUnit(30, 'S'), null);
  assert.equal(pickUnit(1, 'S', []), null);
});
test('споживання зростає з навантаженням', () => {
  const u = pickUnit(1.2, 'S');
  assert.ok(monthlyKWh(1.2, u) > monthlyKWh(0.6, u));
});
test('агрегати калькулятора є в каталозі', () => {
  const s = readFileSync(new URL('../src/data/catalog.json', import.meta.url), 'utf8');
  for (const u of units) assert.ok(s.includes(`"${u.slug}"`), u.slug);
});
