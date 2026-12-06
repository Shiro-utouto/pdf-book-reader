import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import { $, esc } from '../util';

/* ---------- ボタンの説明（ツールチップ） ----------
   data-tip="説明" data-key="キー" のボタンに、マウスを乗せる・キーボードで選ぶと出す（Floating UI で位置を決める）。
   タッチ端末では出さない。 */

let showT: ReturnType<typeof setTimeout>;
let cur: HTMLElement | null = null;

async function show(el: HTMLElement) {
  const tip = $('#tip');
  cur = el;
  tip.innerHTML = esc(el.dataset.tip) + (el.dataset.key ? `<kbd>${esc(el.dataset.key)}</kbd>` : '');
  tip.hidden = false;
  const { x, y } = await computePosition(el, tip, { placement: el.closest('.bb') ? 'top' : 'bottom', middleware: [offset(8), flip(), shift({ padding: 8 })] });
  if (cur !== el) return;
  Object.assign(tip.style, { left: `${x}px`, top: `${y}px` });
  tip.classList.add('on');
}
function hide() {
  clearTimeout(showT);
  cur = null;
  const tip = $('#tip');
  tip.classList.remove('on');
  tip.hidden = true;
}

export function initTips() {
  if (matchMedia('(hover:none)').matches) return;
  document.addEventListener('pointerover', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
    if (!el || el === cur) return;
    clearTimeout(showT);
    showT = setTimeout(() => show(el), cur ? 0 : 450);
  });
  document.addEventListener('pointerout', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
    if (el && !el.contains(e.relatedTarget as Node)) hide();
  });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('focusin', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
    if (el?.matches(':focus-visible')) show(el);
  });
  document.addEventListener('focusout', hide);
}
