import './format';
import { answer } from '../lib/assist.mjs';

type Msg = { role: 'user' | 'assistant'; content: string };
type Link = { label: string; url: string };

/** Текст відповіді без HTML: абзаци, жирний, списки і посилання лише на цей сайт. */
export function render(target: HTMLElement, text: string) {
  target.replaceChildren();
  text.split('\n').forEach((raw, i) => {
    if (i) target.append(document.createElement('br'));
    const line = raw.replace(/^#{1,6}\s+/, '').replace(/^\s*[-*]\s+/, '• ');
    for (const part of line.split(/(\[[^\]]+\]\([^)\s]+\)|\*\*[^*]+\*\*)/g)) {
      const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (link) {
        const url = safeUrl(link[2]);
        if (!url) { target.append(link[1]); continue; }
        const a = document.createElement('a');
        a.href = url; a.textContent = link[1]; a.className = 'font-medium text-cold underline underline-offset-2';
        target.append(a);
      } else if (/^\*\*[^*]+\*\*$/.test(part)) {
        const b = document.createElement('strong'); b.textContent = part.slice(2, -2); target.append(b);
      } else target.append(part);
    }
  });
}
function safeUrl(u: string): string | null {
  try {
    const x = new URL(u, location.origin);
    if (x.protocol === 'tel:' || x.protocol === 'mailto:') return x.href;
    return x.origin === location.origin ? x.href : null;
  } catch { return null; }
}

export function initAssistant() {
  const box = document.querySelector<HTMLDialogElement>('[data-assistant]');
  if (!box) return;
  const log = box.querySelector<HTMLElement>('[data-log]')!;
  const form = box.querySelector('form')!;
  const input = form.querySelector('textarea')!;
  const btn = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const history: Msg[] = [];
  let kb: any = null;
  let busy = false;

  const loadKb = async () => (kb ??= await (await fetch(`${window.LAIR.base}/assistant.json`)).json());
  document.querySelectorAll('[data-assistant-open]').forEach((b) => b.addEventListener('click', () => {
    if (!box.open) box.showModal();
    input.focus();
    loadKb().catch(() => {});
  }));
  box.querySelector('[data-close]')!.addEventListener('click', () => box.close());
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });

  const bubble = (role: Msg['role']) => {
    const p = document.createElement('div');
    p.className = role === 'user' ? 'ml-8 w-fit max-w-[85%] justify-self-end rounded-[14px] bg-cold px-4 py-3 text-white [margin-left:auto] [overflow-wrap:anywhere]' : 'mr-8 rounded-[14px] bg-paper-2 px-4 py-3 [overflow-wrap:anywhere]';
    log.append(p);
    return p;
  };
  const down = () => { log.scrollTop = log.scrollHeight; };
  const addLinks = (links: Link[]) => {
    if (!links.length) return;
    const row = document.createElement('div');
    row.className = 'flex flex-wrap gap-2';
    for (const l of links) { const a = document.createElement('a'); a.href = l.url; a.className = 'chip'; a.textContent = l.label; row.append(a); }
    log.append(row);
  };

  /** Відповідь AI потоком (SSE). Кидає помилку, якщо сервіс недоступний до першого слова. */
  async function askAi(el: HTMLElement): Promise<string> {
    const res = await fetch(window.LAIR.chat, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history.slice(-12), page: location.pathname }), signal: AbortSignal.timeout(90000),
    });
    if (!res.ok || !res.body) throw new Error(String(res.status));
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '', text = '', failed = false;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += value;
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const data = buf.slice(0, i).replace(/^data: /, ''); buf = buf.slice(i + 2);
          if (!data || data.startsWith(':')) continue;
          const ev = JSON.parse(data);
          if (ev.text) { text += ev.text; render(el, text); down(); }
          if (ev.error) failed = true;
        }
      }
    } catch { failed = true; }
    if (!text) throw new Error('empty');
    if (failed) { text += '\n\nВідповідь обірвалася. Спробуйте ще раз.'; render(el, text); }
    return text;
  }

  async function ask(q: string) {
    if (busy || !q) return;
    busy = true; btn.disabled = true;
    box!.querySelector('[data-quick]')?.remove();
    bubble('user').textContent = q;
    history.push({ role: 'user', content: q });
    const el = bubble('assistant');
    el.textContent = 'Шукаю відповідь...';
    down();
    try {
      let text = '';
      if (window.LAIR.chat) { try { text = await askAi(el); } catch { /* нижче довідковий режим */ } }
      if (!text) {
        const a = answer(q, await loadKb());
        text = a.text; render(el, text); addLinks(a.links);
      }
      history.push({ role: 'assistant', content: text.slice(0, 4000) });
    } catch {
      history.pop();
      el.textContent = `Не вдалося завантажити довідник. Зателефонуйте: ${window.LAIR.phone}.`;
    } finally { busy = false; btn.disabled = false; down(); }
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.trim(); if (!busy) { input.value = ''; ask(q); } });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  log.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]'); if (b) ask(b.dataset.ask!); });
}
