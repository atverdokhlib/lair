// Пошук по сайту без сервера: індекс /search-index.json генерується під час збірки.
import { fmt } from './format';
import { find } from '../lib/find.mjs';

interface Item { n: string; t: string; s?: string; p?: number; i?: string; u?: string }
let index: Item[] | null = null;

async function load(): Promise<Item[]> {
  if (index) return index;
  const res = await fetch(`${window.LAIR.base}/search-index.json`);
  index = await res.json();
  return index!;
}

function esc(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }

export function initSearch() {
  document.querySelectorAll<HTMLFormElement>('[data-search]').forEach((form) => {
    const input = form.querySelector<HTMLInputElement>('input')!;
    const box = form.querySelector<HTMLElement>('[data-search-results]')!;
    const render = async () => {
      const q = input.value.trim();
      if (q.length < 2) { box.hidden = true; return; }
      let all: Item[];
      try { all = await load(); } catch { return; }
      if (q !== input.value.trim()) return;
      const items: Item[] = find(all, q);
      const base = window.LAIR.base;
      box.innerHTML = items.length
        ? items.map((it) => it.u
          ? `<a href="${base}${esc(it.u)}" class="flex items-center gap-3 px-3 py-2.5 hover:bg-paper-2">
            <span class="min-w-0 flex-1"><span class="block text-[14px] font-medium text-ink">${esc(it.n)}</span><span class="block text-[12px] text-mute">${esc(it.t)}</span></span></a>`
          : `<a href="${base}/product/${it.s}/" class="flex items-center gap-3 px-3 py-2.5 hover:bg-paper-2">
            <img src="${base}${it.i}" alt="" class="h-12 w-12 shrink-0 rounded-md bg-white object-contain" loading="lazy" />
            <span class="min-w-0 flex-1"><span class="block truncate text-[14px] font-medium text-ink">${esc(it.n)}</span><span class="block text-[12px] text-mute">${esc(it.t)}</span></span>
            <span class="text-[14px] font-semibold whitespace-nowrap">${it.p! > 0 ? fmt(it.p!) : 'Ціну уточнюйте'}</span></a>`).join('')
        : `<p class="px-4 py-4 text-sm text-mute">Нічого не знайдено. Спробуйте модель, наприклад «AIR-L12», код помилки «F6» або слово «гарантія».</p>`;
      box.hidden = false;
    };
    input.addEventListener('input', render);
    input.addEventListener('focus', () => { load(); if (input.value.trim().length >= 2) render(); });
    form.addEventListener('submit', (e) => { e.preventDefault(); box.querySelector<HTMLAnchorElement>('a')?.click(); });
    document.addEventListener('click', (e) => { if (!form.contains(e.target as Node)) box.hidden = true; });
  });
}
