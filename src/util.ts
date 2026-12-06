export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
export const $$ = <T extends HTMLElement = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const uidGen = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** canvas.toBlob が数秒かかることがあるので、toDataURL から同期的に作る */
export const toBlobSync = (c: HTMLCanvasElement, q = 0.88) => {
  const d = atob(c.toDataURL('image/jpeg', q).split(',')[1]);
  const u = new Uint8Array(d.length);
  for (let i = 0; i < d.length; i++) u[i] = d.charCodeAt(i);
  return new Blob([u], { type: 'image/jpeg' });
};

/** マーカー・付箋の色 */
export const COLORS = ['#ffd84d', '#7ee08a', '#ff8fb8', '#7cc4ff', '#c9a7ff'];
/** しおりの色 */
export const BMC = ['#d23a2a', '#f08c00', '#2f9e44', '#1c7ed6', '#7048e8'];

export const reduced = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

/** 全角数字を半角にしてから整数にする */
export const parseNum = (s: string) => parseInt(String(s).replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248)));

/** 検索用の正規化（全角半角・大文字小文字・空白をそろえる） */
export const norm = (s: string) => String(s).normalize('NFKC').toLowerCase().replace(/\s+/g, '');

export const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

const timers: Record<string, ReturnType<typeof setTimeout>> = {};
export function debounce(k: string, ms: number, fn: () => void) {
  clearTimeout(timers[k]);
  timers[k] = setTimeout(() => {
    delete timers[k];
    fn();
  }, ms);
}
/** 待っている debounce をすぐ実行する（prefix に合うものだけ） */
export function flushDebounced(match: (k: string) => boolean, run: (k: string) => void) {
  for (const k in timers) {
    if (!match(k)) continue;
    clearTimeout(timers[k]);
    delete timers[k];
    run(k);
  }
}
