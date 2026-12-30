// Пошук по сайту: товари, коди помилок, сторінки, інструкції, статті. Індекс: src/pages/search-index.json.ts.
const LAT = { с: 'c', н: 'h', і: 'i', е: 'e', о: 'o', р: 'p', а: 'a', х: 'x', к: 'k', м: 'm', т: 't', в: 'b' };
const norm = (s) => s.toLowerCase().replace(/[а-яі]/g, (c) => LAT[c] ?? c).replace(/[\s\-_/()|.,:]+/g, '');
/** Корінь слова: «інструкції» і «інструкція» мають збігатися. */
const stem = (w) => (w.length > 7 ? w.slice(0, -3) : w.length > 5 ? w.slice(0, -2) : w.length > 4 ? w.slice(0, -1) : w);
const words = (s) => s.toLowerCase().replace(/[’`]/g, "'").split(/[^\p{L}\p{N}'.-]+/u).filter(Boolean);

/** Код помилки в запиті: F6, «помилка е4», «Р 4». Нуль і літеру О не розрізняємо. */
function codeOf(q) {
  const m = q.toLowerCase().match(/(?<![\p{L}\p{N}-])([a-zефрап])[\s-]?([\da-zеофа])(?![\p{L}\p{N}])/u);
  if (!m) return null;
  const map = { е: 'e', р: 'p', п: 'p', ф: 'f', а: 'a', о: '0', o: '0' };
  return [...(m[1] + m[2])].map((c) => map[c] ?? c).join('');
}

/** @param {any[]} index @param {string} query */
export function find(index, query, limit = 8) {
  const q = query.trim();
  if (q.length < 2) return [];
  const code = codeOf(q), nq = norm(q), qw = words(q).map(stem);
  const score = (it) => {
    if (it.e) return code && it.e.toLowerCase().replace(/o/g, '0') === code ? 100 : 0;
    if (nq.length >= 3 && norm(it.n).includes(nq)) return it.s ? 60 : 50;
    const has = (text) => { const tw = words(text); return qw.length > 0 && qw.every((w) => tw.some((x) => x.startsWith(w))); };
    if (has(`${it.n} ${it.t}`)) return it.s ? 40 : 45;
    return it.k && has(`${it.n} ${it.t} ${it.k}`) ? 20 : 0;
  };
  return index.map((it, i) => ({ it, i, s: score(it) })).filter((x) => x.s).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, limit).map((x) => x.it);
}
