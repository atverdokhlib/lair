// Дані калькулятора холодильної камери (/calc/). Формула: src/lib/coldroom.mjs.
// t: звична температура зберігання, °C. cp і cpFrozen: теплоємність до і після замерзання, кДж/(кг·К).
// freeze: температура замерзання, water: частка води. heat і heatPerDeg: тепло, яке продукт виділяє сам, Вт/кг.
export const goods = [
  { id: 'milk', name: 'Молоко', t: 4, cp: 3.9, freeze: -0.5, water: 0.87, cpFrozen: 1.8, heat: 0.02, heatPerDeg: 0.001 },
  { id: 'meat', name: "М'ясо", t: 2, cp: 3.2, freeze: -1.5, water: 0.65, cpFrozen: 1.8, heat: 0.01, heatPerDeg: 0.0005 },
  { id: 'poultry', name: 'Птиця', t: 2, cp: 3.3, freeze: -1.5, water: 0.65, cpFrozen: 1.8, heat: 0.01, heatPerDeg: 0.0005 },
  { id: 'fish', name: 'Риба', t: 0, cp: 3.4, freeze: -2, water: 0.7, cpFrozen: 1.9, heat: 0.012, heatPerDeg: 0.0008 },
  { id: 'cheese', name: 'Сир', t: 6, cp: 2.1, freeze: -5, water: 0.55, cpFrozen: 1.5, heat: 0.015, heatPerDeg: 0.001 },
  { id: 'yogurt', name: 'Йогурт', t: 4, cp: 3.8, freeze: -1, water: 0.85, cpFrozen: 1.7, heat: 0.018, heatPerDeg: 0.001 },
  { id: 'vegetables', name: 'Овочі', t: 6, cp: 4.0, freeze: -1, water: 0.9, cpFrozen: 1.9, heat: 0.15, heatPerDeg: 0.02 },
  { id: 'fruits', name: 'Фрукти', t: 4, cp: 3.7, freeze: -1, water: 0.85, cpFrozen: 1.8, heat: 0.12, heatPerDeg: 0.018 },
  { id: 'flowers', name: 'Квіти', t: 6, cp: 3.6, freeze: -0.5, water: 0.8, cpFrozen: 1.7, heat: 0.25, heatPerDeg: 0.03 },
  { id: 'beer', name: 'Напої, пиво', t: 6, cp: 4.1, freeze: -2, water: 0.9, cpFrozen: 1.9, heat: 0.001, heatPerDeg: 0 },
  { id: 'pharma', name: 'Ліки', t: 4, cp: 3.5, freeze: 0, water: 0.7, cpFrozen: 1.7, heat: 0.001, heatPerDeg: 0 },
  { id: 'bread', name: 'Хліб, випічка', t: 18, cp: 2.8, freeze: -3, water: 0.35, cpFrozen: 1.4, heat: 0.005, heatPerDeg: 0.0002 },
  { id: 'icecream', name: 'Морозиво', t: -18, cp: 2.1, freeze: -5, water: 0.6, cpFrozen: 1.5, heat: 0.001, heatPerDeg: 0 },
];

/** Огородження: шари { k: теплопровідність Вт/(м·К), mm: товщина }. */
export const walls = [
  { id: 'p80', name: 'Сендвіч-панель 80 мм', layers: [{ k: 0.03, mm: 80 }] },
  { id: 'p100', name: 'Сендвіч-панель 100 мм', layers: [{ k: 0.03, mm: 100 }] },
  { id: 'p120', name: 'Сендвіч-панель 120 мм', layers: [{ k: 0.03, mm: 120 }] },
  { id: 'brick-eps', name: 'Цегла і 100 мм пінопласту', layers: [{ k: 0.6, mm: 200 }, { k: 0.038, mm: 100 }] },
  { id: 'brick', name: 'Цегла без утеплення', bare: true, layers: [{ k: 0.6, mm: 200 }] },
];
export const bareFloor = [{ k: 1.74, mm: 200 }]; // бетонна підлога без утеплення

/** ECO-COOL: холодопродуктивність за різниці температур 8 °C (режим SC2) і потужність вентиляторів. Дані має підтвердити LAir. */
export const units = [
  { slug: 'eco-cool-s2-0k', series: 'S', kw: 1.7, fanW: 159 },
  { slug: 'eco-cool-s3-1k', series: 'S', kw: 2.06, fanW: 159 },
  { slug: 'eco-cool-s4-1k', series: 'S', kw: 3.1, fanW: 210 },
  { slug: 'eco-cool-s6-0k', series: 'S', kw: 4.1, fanW: 210 },
  { slug: 'eco-cool-dd2-0k', series: 'DD', kw: 1.88, fanW: 240 },
  { slug: 'eco-cool-dd3-1k', series: 'DD', kw: 2.62, fanW: 280 },
  { slug: 'eco-cool-dd4-1k', series: 'DD', kw: 3.63, fanW: 360 },
  { slug: 'eco-cool-dd6-0k', series: 'DD', kw: 4.32, fanW: 420 },
];
