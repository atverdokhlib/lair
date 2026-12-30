// Спільна логіка настільного і мобільного калькуляторів камери: формула, межі застосування, заявка менеджеру.
// Формулу міняти лише тут. Перевірка: test/calc.test.mjs. Опис: docs/README.md, розділ 11.
(function (root) {
  const C = {
    PANEL: 'sandwich-panel', PANEL_MM: 80,   // типове огородження на старті
    R_SURFACE: 0.17,                         // опори тепловіддачі, м²·К/Вт
    U_WARN: 0.6,                             // вище цього, Вт/(м²·К), поверхню вважаємо неутепленою
    DOOR_FACTOR: 0.8,                        // частка тепла, що заходить через відчинені двері
    PERSON_KW: 0.35,                         // тепло від однієї людини в камері, кВт
    AIR: 1.29 * 1.006,                       // кДж/(м³·К)
    T_MIN: 0,                                // ECO-COOL: нижня межа температури всередині, °C
  }

  /** U поверхні. layers: [{ k, mm }], u: готовий коефіцієнт (скло). */
  function uValue({ u, layers = [] }) {
    if (u) return u
    const known = layers.filter((l) => l.k > 0 && l.mm > 0)
    const R = known.reduce((s, l) => s + l.mm / 1000 / l.k, 0)
    return R > 0 ? 1 / (C.R_SURFACE + R) : 5
  }

  /** Тепло, яке забирають від продукту за добу, кДж. */
  function productEnergy({ mass, turn, tInit, cp, freeze, water, cpFrozen }, tIn) {
    const m = mass * turn
    if (tIn < freeze && tInit > freeze) return m * (cp * (tInit - freeze) + water * 334 + cpFrozen * (freeze - tIn))
    return m * cp * Math.max(0, tInit - tIn)
  }

  /** Запас: більший, якщо частину огородження задано лише коефіцієнтом U або не вказано продуктів. */
  function safetyFactor(roughSurfaces, products) {
    const x = roughSurfaces * 0.1 + (products ? 0 : 0.2)
    return x > 0.4 ? 0.5 : x > 0.2 ? 0.47 : x > 0.05 ? 0.45 : 0.42
  }

  /** Навантаження в кВт. Тепло продукту враховуємо один раз: розподілене на час охолодження. */
  function load(d) {
    const dT = Math.max(0, d.tOut - d.tIn)
    const walls = d.surfaces.reduce((s, x) => s + uValue(x) * x.area * dT, 0) / 1000
    let respiration = 0, cooling = 0, dayKWh = 0
    for (const p of d.products) {
      const kJ = productEnergy(p, d.tIn)
      dayKWh += kJ / 3600
      cooling += kJ / (Math.min(24, p.hours > 0 ? p.hours : 4) * 3600)
      respiration += (p.respirationW || 0) / 1000
    }
    const door = d.doorOpenings * d.doorSeconds * d.doorArea * C.DOOR_FACTOR * C.AIR * dT / 86400
    const extra = door + d.lightingW / 1000 + d.people * C.PERSON_KW + d.equipmentW / 1000
    const total = walls + respiration + cooling + extra
    const sf = safetyFactor(d.surfaces.filter((x) => x.u).length, d.products.length)
    return { walls, respiration, cooling, extra, dayKWh, total, sf, reserve: total * sf, recommended: total * (1 + sf) }
  }

  /** Назви поверхонь без утеплення. */
  const uninsulated = (surfaces) => surfaces.filter((x) => uValue(x) > C.U_WARN).map((x) => x.name)

  const api = { C, uValue, productEnergy, safetyFactor, load, uninsulated }
  if (typeof document === 'undefined') { root.LairCalc = api; return }

  // ── Сторінка ──
  const num = (el, d = 0) => { const n = parseFloat(el && el.value); return Number.isFinite(n) ? n : d }
  const byId = (id) => document.getElementById(id)

  /** Поверхні з форми. Картки в обох версіях мають однакові класи полів. */
  api.readSurfaces = (cards, areas, getMat) => cards.map((c, i) => {
    const mat = getMat(c.querySelector('.mat')?.value)
    const lay = (id, th) => { const m = getMat(id); return m && m.k && id !== 'no_insulation' ? { k: m.k, mm: th } : null }
    const layers = [lay(mat?.id, num(c.querySelector('.thick'))), lay(c.querySelector('.ins')?.value, num(c.querySelector('.insTh')))]
    c.querySelectorAll('.ins-layer-row').forEach((r) => layers.push(lay(r.querySelector('.ins-add')?.value, num(r.querySelector('.insTh-add')))))
    return { name: (c.querySelector('.surface-title, .surf-card-title')?.textContent || '').trim(), area: areas[i] || 0, u: mat?.u, layers: layers.filter(Boolean) }
  })

  api.readExtras = () => ({
    doorOpenings: num(byId('doorOpenings')), doorSeconds: num(byId('doorDuration'), 30), doorArea: num(byId('doorSize'), 1) * 2,
    lightingW: num(byId('lightingW')), people: num(byId('numPeople')), equipmentW: num(byId('equipmentW')),
  })

  const f = (n) => n.toFixed(2).replace('.', ',')
  const box = (cls, html) => `<div class="lc-note ${cls}">${html}</div>`

  /** Зауваження над результатом: немає утеплення, температура поза межами ECO-COOL. */
  api.notes = (el, d) => {
    if (!el) return
    const bare = uninsulated(d.surfaces)
    let html = ''
    if (d.tIn < C.T_MIN) html += box('lc-stop', `<b>ECO-COOL не підходить для ${d.tIn} °C.</b> Ці агрегати тримають від 0 до +25 °C. Показуємо лише теплове навантаження. Для морозильної камери потрібне інше обладнання: надішліть розрахунок, менеджер підкаже варіант.`)
    if (d.tOut <= d.tIn) html += box('lc-warn', 'Зовні не тепліше, ніж усередині. Вкажіть найвищу температуру зовні, інакше потужність буде заниженою.')
    if (bare.length) html += box('lc-warn', `<b>Немає достатнього утеплення:</b> ${bare.join(', ')}. Через це потужність і витрати на електроенергію значно вищі. Типово камеру роблять із сендвіч-панелей від 80 мм.`)
    el.innerHTML = html
    el.hidden = !html
  }

  /** Кнопка «Надіслати розрахунок»: текст іде у форму заявки через sessionStorage. */
  api.request = (btn, d, r, unit) => {
    if (!btn) return
    btn.hidden = false
    btn.onclick = () => {
      const text = [
        `Розрахунок холодильної камери ${String(d.L).replace('.', ',')}×${String(d.W).replace('.', ',')}×${String(d.H).replace('.', ',')} м.`,
        `Усередині ${d.tIn} °C, зовні ${d.tOut} °C.`,
        `Огородження: ${d.wallText}.`,
        d.productText ? `Продукти: ${d.productText}.` : '',
        `Потрібна потужність: ${f(r.recommended)} кВт із запасом ${Math.round(r.sf * 100)}%.`,
        unit ? `Калькулятор підібрав: ${unit}.` : '',
        d.tIn < C.T_MIN ? 'Потрібна морозильна камера, підкажіть обладнання.' : 'Перевірте, будь ласка, розрахунок і підкажіть ціну.',
      ].filter(Boolean).join('\n')
      try { sessionStorage.setItem('lair-calc', text.slice(0, 1900)) } catch { /* приватний режим: форма відкриється порожньою */ }
      location.href = '../backcall/?topic=calc'
    }
  }

  /** Стислий опис огородження і продуктів для заявки. */
  api.describe = (cards, items) => {
    const groups = new Map()
    cards.forEach((c) => {
      const opt = (s) => c.querySelector(s)?.selectedOptions[0]?.textContent.replace(/\s*\(?\b[kU]=.*$/, '').trim() || ''
      const ins = c.querySelector('.ins')?.value
      const t = `${opt('.mat').replace(/\s*\d+\s*мм$/, '')} ${num(c.querySelector('.thick'))} мм${ins && ins !== 'no_insulation' ? ` + ${opt('.ins')} ${num(c.querySelector('.insTh'))} мм` : ''}`
      const n = (c.querySelector('.surface-title, .surf-card-title')?.textContent || '').replace(/\s*\(.*\)/, '').trim().toLowerCase()
      groups.set(t, [...(groups.get(t) || []), n])
    })
    const wallText = [...groups].map(([t, n]) => (groups.size === 1 ? t : `${n.join(', ')}: ${t}`)).join('; ')
    const productText = items.map((i) => `${(i.querySelector('.ptype')?.selectedOptions[0]?.textContent || '').replace(/\s*\(.*$/, '').trim()} ${num(i.querySelector('.pmass'))} кг, оборот ${num(i.querySelector('.pturn'))}% на добу`).join('; ')
    return { wallText, productText }
  }

  root.LairCalc = api
})(typeof window === 'undefined' ? globalThis : window)
