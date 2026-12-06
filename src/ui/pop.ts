import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import { $, COLORS } from '../util';

/* ---------- ポップアップ・お知らせ ---------- */

type Pop = HTMLElement & { _close?: (() => void) | null };
export const pop = () => $('#pop') as Pop;

let anchor = { x: 0, y: 0 };

export function showPop(x: number, y: number, html: string) {
  const p = pop();
  p.innerHTML = html;
  p.hidden = false;
  anchor = { x, y };
  repositionPop();
  return p;
}

/** 中身が変わって大きさが変わったら、画面からはみ出さないよう置き直す（Floating UI。下に入らなければ上に出す） */
export function repositionPop() {
  const p = pop();
  if (p.hidden) return;
  const { x, y } = anchor;
  const ref = { getBoundingClientRect: () => ({ x, y: y - 22, left: x, right: x, top: y - 22, bottom: y, width: 0, height: 22 }) as DOMRect };
  // まず同期的にだいたいの場所へ（テストや素早い操作でも、ずれた位置に一瞬出ないように）
  const w = p.offsetWidth;
  const h = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px';
  p.style.top = (y + h + 12 > innerHeight ? Math.max(8, y - h - 30) : y + 10) + 'px';
  computePosition(ref, p, { strategy: 'fixed', placement: 'bottom', middleware: [offset(10), flip({ padding: 8 }), shift({ padding: 8 })] }).then(({ x: px, y: py, placement }) => {
    if (p.hidden) return;
    Object.assign(p.style, { left: `${px}px`, top: `${py}px` });
    p.dataset.side = placement.split('-')[0];
  });
}

export function hidePop() {
  const p = pop();
  if (p.hidden) return;
  // 閉じたメニューにフォーカスが残ると、矢印キーでめくれなくなる
  if (p.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  p.hidden = true;
  p.onclick = null;
  p.classList.remove('wide');
  p.oninput = null;
  p._close?.();
  p._close = null;
}

export const dots = (sel?: string, colors = COLORS, label = 'この色') =>
  colors.map((c) => `<button class="dot" data-c="${c}" style="--c:${c}" aria-label="${label}${sel === c ? '（選択中）' : ''}"></button>`).join('');

let toastT: ReturnType<typeof setTimeout>;
let toastFn: (() => void) | null | undefined;
/** 下にお知らせを出す。undo を渡すと「元に戻す」ボタンが付く */
export function toast(t: string, undo?: () => void) {
  $('#toastT').textContent = t;
  $('#toastB').hidden = !undo;
  toastFn = undo;
  $('#toast').hidden = false;
  toastMs = undo ? 8000 : 2400;
  armToast();
}
let toastMs = 2400;
const armToast = () => {
  clearTimeout(toastT);
  toastT = setTimeout(() => ($('#toast').hidden = true), toastMs);
};

export async function copy(t: string) {
  try {
    await navigator.clipboard.writeText(t);
    toast('コピーしました');
  } catch {
    toast('コピーできませんでした');
  }
}

export function initPop() {
  // マウスを乗せている間・フォーカスがある間は消さない
  $('#toast').addEventListener('pointerenter', () => clearTimeout(toastT));
  $('#toast').addEventListener('pointerleave', armToast);
  $('#toast').addEventListener('focusin', () => clearTimeout(toastT));
  $('#toastB').onclick = () => {
    toastFn?.();
    toastFn = null;
    $('#toast').hidden = true;
  };
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    const p = pop();
    if (!p.hidden && !p.contains(t) && !t.closest('.note,.rib,#bBm,#bView')) hidePop();
  });
}
