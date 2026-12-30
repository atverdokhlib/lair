// Розрахунок холодильної камери для сторінки /calc/. Перевірка: test/calc.test.mjs. Опис: docs/README.md, розділ 11.
import { bareFloor, goods, units, walls } from '../data/coldroom.mjs';

export const K = {
  R_SURFACE: 0.17,      // опори тепловіддачі, м²·К/Вт
  DOOR_FACTOR: 0.8,     // частка тепла, що заходить через відчинені двері
  DOOR_M2: 2,           // двері 1×2 м
  DOOR_S: 30,           // одне відкриття, с
  PERSON_KW: 0.35,      // тепло від однієї людини в камері
  LIGHT_KW: 0.04,       // освітлення
  AIR: 1.29 * 1.006,    // кДж/(м³·К)
  RESERVE: 0.42,        // запас потужності
  T_MIN: 0, T_MAX: 25,  // межі ECO-COOL усередині, °C
  MAX_UNITS: 4,         // більше агрегатів: лише індивідуальний розрахунок
  COP: 2.5, DEFROST_H: 1, // для витрат: ефективність і зупинка на відтавання, год/добу
};

export const uValue = (layers) => 1 / (K.R_SURFACE + layers.reduce((s, l) => s + l.mm / 1000 / l.k, 0));

/** Тепло, яке забирають від продукту, кДж. */
export function productEnergy(p, kg, from, to) {
  if (to < p.freeze && from > p.freeze) return kg * (p.cp * (from - p.freeze) + p.water * 334 + p.cpFrozen * (p.freeze - to));
  return kg * p.cp * Math.max(0, from - to);
}

/**
 * @param {{ length: number, width: number, height: number, tIn: number, tOut: number, wall: string, floorBare?: boolean,
 *   good: string, mass: number, turn: number, tGood: number, hours: number, doors: number, people: number }} d
 * turn: частка продуктів, що оновлюється за добу; hours: за скільки годин їх треба охолодити.
 */
export function coldLoad(d) {
  const p = goods.find((x) => x.id === d.good), w = walls.find((x) => x.id === d.wall);
  if (!p || !w) throw new Error('coldroom: невідомий продукт або огородження');
  const dT = Math.max(0, d.tOut - d.tIn), base = d.length * d.width;
  const side = 2 * (d.length + d.width) * d.height + base; // стіни і стеля
  const shell = (uValue(w.layers) * side + uValue(d.floorBare ? bareFloor : w.layers) * base) * dT / 1000;
  const cooling = productEnergy(p, d.mass * d.turn, d.tGood, d.tIn) / (Math.min(24, Math.max(1, d.hours)) * 3600);
  const own = d.mass * (p.heat + p.heatPerDeg * Math.max(0, d.tIn)) * (d.tIn < 0 ? 0.1 : 1) / 1000;
  const door = d.doors * K.DOOR_S * K.DOOR_M2 * K.DOOR_FACTOR * K.AIR * dT / 86400;
  const other = door + d.people * K.PERSON_KW + K.LIGHT_KW;
  const total = shell + cooling + own + other;
  return { shell, goods: cooling + own, other, reserve: total * K.RESERVE, need: total * (1 + K.RESERVE) };
}

/** Найкращий варіант серії: найменше агрегатів, серед рівних найменший запас. null: потрібен індивідуальний розрахунок. */
export function pickUnit(need, series, list = units) {
  const best = list.filter((u) => u.series === series).map((u) => ({ ...u, count: Math.max(1, Math.ceil(need / u.kw - 1e-9)) }))
    .sort((a, b) => a.count - b.count || a.kw - b.kw)[0];
  return best && best.count <= K.MAX_UNITS ? best : null;
}

/** Орієнтовне споживання, кВт·год за місяць. */
export function monthlyKWh(need, unit, people = 0) {
  const kw = unit.kw * unit.count, hours = 24 - K.DEFROST_H;
  const day = (kw / K.COP) * Math.min(0.85, need / kw) * hours + (unit.fanW * unit.count / 1000) * hours + (K.LIGHT_KW + people * 0.05) * 24;
  return day * 30;
}
