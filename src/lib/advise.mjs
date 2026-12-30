// Підбір кондиціонера за приміщенням. Одне правило для сторінки /pidbir/, помічника і тестів.
// Орієнтир: 100 Вт на 1 м² при стелі 2,7 м, плюс поправки на сонце, людей і техніку.
export const NOMINALS = [
  { size: '09', kw: 2.5, area: 25 },
  { size: '12', kw: 3.5, area: 35 },
  { size: '18', kw: 5.0, area: 50 },
  { size: '24', kw: 7.1, area: 70 },
];

/** @param {{ area: number, height?: number, sunny?: boolean, people?: number, devices?: number }} o */
export function needKw({ area, height = 2.7, sunny = false, people = 2, devices = 0 }) {
  const base = area * 0.1 * (height / 2.7) * (sunny ? 1.15 : 1);
  return Math.round((base + Math.max(0, people - 2) * 0.1 + devices * 0.3) * 100) / 100;
}

/** Найменший типорозмір, номінальна потужність якого не менша за потрібну. null: одного блока замало. */
export function pickSize(kw) {
  return NOMINALS.find((n) => n.kw + 1e-9 >= kw) ?? null;
}
