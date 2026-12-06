import { G, S, saveG } from '../state';
import { $ } from '../util';
import { buildBook } from '../core/book';

/* ---------- 拡大（ボタン・Ctrl+ホイール/トラックパッドのピンチ・2本指のピンチ・ドラッグで移動） ----------
   動かしている間は CSS で拡大して見せ、指を離したら（止まったら）その倍率でページを描き直してくっきりさせる。 */

export const ZMIN = 1;
export const ZMAX = 4;
const STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4];
const clampZ = (z: number) => Math.min(ZMAX, Math.max(ZMIN, Math.round(z * 100) / 100));

function showPct() {
  $('#bZoomPct').textContent = Math.round(G.zoom * 100) + '%';
  $('#stage').classList.toggle('zoomed', G.zoom > 1);
  $<HTMLButtonElement>('#bZoomOut').disabled = G.zoom <= ZMIN;
  $<HTMLButtonElement>('#bZoomIn').disabled = G.zoom >= ZMAX;
}

/** 倍率を変える。anchor（画面上の点）の下にある場所が動かないようにスクロールを合わせる */
export function setZoomTo(z: number, anchor?: { x: number; y: number }) {
  cancelPreview();
  z = clampZ(z);
  const st = $('#stage');
  const bk = $('#book');
  const sr = st.getBoundingClientRect();
  const a = anchor || { x: sr.left + sr.width / 2, y: sr.top + sr.height / 2 };
  const b0 = bk.getBoundingClientRect();
  const fx = b0.width ? (a.x - b0.left) / b0.width : 0.5;
  const fy = b0.height ? (a.y - b0.top) / b0.height : 0.5;
  G.zoom = z;
  saveG();
  showPct();
  if (!S.pdf) return;
  buildBook();
  const b1 = bk.getBoundingClientRect();
  st.scrollLeft += b1.left + fx * b1.width - a.x;
  st.scrollTop += b1.top + fy * b1.height - a.y;
}

export function zoomStep(dir: 1 | -1 | 0, anchor?: { x: number; y: number }) {
  if (dir === 0) return setZoomTo(1);
  const z = G.zoom;
  const nz = dir > 0 ? STEPS.find((s) => s > z + 0.01) ?? ZMAX : [...STEPS].reverse().find((s) => s < z - 0.01) ?? ZMIN;
  setZoomTo(nz, anchor);
}

/* ピンチ中は #book を CSS で拡大して見せる */
let preview: { scale: number; anchor: { x: number; y: number } } | null = null;
let wheelT: ReturnType<typeof setTimeout> | undefined;
let acc = 1;
/** 途中のピンチの見た目をやめる（ボタンなどで倍率を決めたとき） */
function cancelPreview() {
  clearTimeout(wheelT);
  acc = 1;
  preview = null;
  const bk = $('#book');
  bk.style.transform = '';
  bk.style.transformOrigin = '';
  bk.classList.remove('pinching');
}
function previewScale(scale: number, anchor: { x: number; y: number }) {
  const bk = $('#book');
  const target = clampZ(G.zoom * scale);
  scale = target / G.zoom;
  preview = { scale, anchor };
  const b = bk.getBoundingClientRect();
  bk.classList.add('pinching');
  if (!bk.classList.contains('pinching')) bk.style.transformOrigin = `${anchor.x - b.left}px ${anchor.y - b.top}px`;
  bk.style.transform = `scale(${scale})`;
}
function commitPreview() {
  const p = preview;
  cancelPreview();
  if (p && Math.abs(p.scale - 1) > 0.01) setZoomTo(G.zoom * p.scale, p.anchor);
}

export function initZoom() {
  const st = $('#stage');
  showPct();
  $('#bZoomIn').onclick = () => zoomStep(1);
  $('#bZoomOut').onclick = () => zoomStep(-1);
  $('#bZoomPct').onclick = () => zoomStep(0);

  // Ctrl+ホイール（Windows のトラックパッドのピンチもこれになる）
  st.addEventListener(
    'wheel',
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || !S.pdf) return;
      e.preventDefault();
      acc *= Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025));
      previewScale(acc, { x: e.clientX, y: e.clientY });
      clearTimeout(wheelT);
      wheelT = setTimeout(commitPreview, 220);
    },
    { passive: false },
  );

  // 2本指のピンチ（iPad・スマホ）
  let pinch: { d0: number } | null = null;
  const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = (t: TouchList) => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
  st.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2 && S.pdf) {
        pinch = { d0: dist(e.touches) };
        e.preventDefault();
      }
    },
    { passive: false },
  );
  st.addEventListener(
    'touchmove',
    (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      previewScale(dist(e.touches) / pinch.d0, mid(e.touches));
    },
    { passive: false },
  );
  st.addEventListener('touchend', (e) => {
    if (pinch && e.touches.length < 2) {
      pinch = null;
      commitPreview();
    }
  });
  // Safari のジェスチャー（トラックパッド）では標準の拡大を止める
  st.addEventListener('gesturestart', (e) => e.preventDefault());

  // 拡大中は、文字以外の場所をドラッグして動かせる（選択ツールのとき・マウス）
  let pan: { x: number; y: number; sl: number; st: number } | null = null;
  st.addEventListener('pointerdown', (e) => {
    if (G.zoom <= 1 || S.tool !== 'select' || e.pointerType !== 'mouse' || e.button !== 0 || document.body.classList.contains('loupe-on')) return;
    const t = e.target as HTMLElement;
    if (t.closest('.textLayer span,.note,.rib,button,.pf-host')) return;
    pan = { x: e.clientX, y: e.clientY, sl: st.scrollLeft, st: st.scrollTop };
    st.classList.add('panning');
    st.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  st.addEventListener('pointermove', (e) => {
    if (!pan) return;
    st.scrollLeft = pan.sl - (e.clientX - pan.x);
    st.scrollTop = pan.st - (e.clientY - pan.y);
  });
  const endPan = () => {
    pan = null;
    st.classList.remove('panning');
  };
  st.addEventListener('pointerup', endPan);
  st.addEventListener('pointercancel', endPan);
}
