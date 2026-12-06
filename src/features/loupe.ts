import { S } from '../state';
import { $ } from '../util';

/* ---------- 虫眼鏡 ----------
   ページの上で、丸いレンズの中をくっきり拡大して見せる。レンズ用にページを高い解像度で描き直してから使う。
   マウスは動かすだけ、タッチは押したまま動かす（指で隠れないように、レンズは指の少し上に出す）。 */

const D = 240; // レンズの直径（CSS px）
const MAG = 2.5; // 表示に対する倍率
const MAX_PIXELS = 24e6;

let on = false;
const hiRes = new Map<string, Promise<HTMLCanvasElement>>();

/** そのページをレンズ用に高解像度で描く（最近の3枚だけ取っておく） */
function getHiRes(p: number, displayW: number) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const key = `${p}|${Math.round(displayW)}`;
  let pr = hiRes.get(key);
  if (!pr) {
    pr = (async () => {
      const page = await S.pdf!.getPage(p);
      const v1 = page.getViewport({ scale: 1 });
      let scale = (displayW / v1.width) * MAG * dpr;
      if (v1.width * v1.height * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (v1.width * v1.height));
      const vp = page.getViewport({ scale });
      const c = document.createElement('canvas');
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      await page.render({ canvas: c, viewport: vp }).promise;
      return c;
    })();
    hiRes.set(key, pr);
    while (hiRes.size > 3) hiRes.delete(hiRes.keys().next().value!);
  }
  return pr;
}

let pending = 0;
async function draw(pg: HTMLElement, cx: number, cy: number, touch: boolean) {
  const lens = $<HTMLCanvasElement>('#loupe');
  const b = pg.getBoundingClientRect();
  const fx = (cx - b.left) / b.width;
  const fy = (cy - b.top) / b.height;
  if (fx < 0 || fy < 0 || fx > 1 || fy > 1) {
    lens.hidden = true;
    return;
  }
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (lens.width !== D * dpr) lens.width = lens.height = D * dpr;
  lens.hidden = false;
  lens.style.left = cx + 'px';
  lens.style.top = (touch ? cy - D / 2 - 40 : cy) + 'px';
  const p = +pg.dataset.p!;
  const ctx = lens.getContext('2d')!;
  // まずは表示中の canvas を引き伸ばして出し、高解像度ができたら描き直す
  const paint = (src: HTMLCanvasElement) => {
    const k = src.width / b.width;
    const sw = (D / MAG) * k;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, lens.width, lens.height);
    ctx.drawImage(src, fx * src.width - sw / 2, fy * src.height - sw / 2, sw, sw, 0, 0, lens.width, lens.height);
    // マーカーも重ねる
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.globalCompositeOperation = 'multiply';
    const scale = (lens.width / (D / MAG)) * 1; // 表示 px → レンズ px
    const ox = fx * b.width - D / MAG / 2;
    const oy = fy * b.height - D / MAG / 2;
    for (const m of S.ann[p]?.marks || []) {
      ctx.fillStyle = m.c;
      for (const r of m.r) ctx.fillRect((r[0] * b.width - ox) * scale, (r[1] * b.height - oy) * scale, r[2] * b.width * scale, r[3] * b.height * scale);
    }
    ctx.restore();
  };
  const cv = pg.querySelector('canvas');
  if (cv) paint(cv);
  const id = ++pending;
  const hi = await getHiRes(p, b.width);
  if (id === pending && !lens.hidden) paint(hi);
}

export function setLoupe(v: boolean) {
  on = v;
  document.body.classList.toggle('loupe-on', v);
  $('#bLoupe').setAttribute('aria-pressed', String(v));
  if (!v) $('#loupe').hidden = true;
  else hiRes.clear();
}
export const toggleLoupe = () => setLoupe(!on);

export function initLoupe() {
  const st = $('#stage');
  $('#bLoupe').onclick = toggleLoupe;
  let touching = false;
  const pgAt = (e: PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const pg = el?.closest<HTMLElement>('.pg[data-p]');
    return pg && !pg.closest('.pf-host,.leaf') ? pg : null;
  };
  // 虫眼鏡を使っている間は、ほかの道具（マーカー・付箋など）を動かさない
  st.addEventListener(
    'click',
    (e) => {
      // ページの上だけ止める（端の「次へ」ボタンなどは使えるように）
      if (on && (e.target as HTMLElement).closest('.pg')) e.stopPropagation();
    },
    { capture: true },
  );
  st.addEventListener('pointerdown', (e) => {
    if (!on || !(e.target as HTMLElement).closest('.pg')) return;
    e.stopPropagation();
    if (e.pointerType !== 'mouse') {
      touching = true;
      st.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
    const pg = pgAt(e);
    if (pg) draw(pg, e.clientX, e.clientY, e.pointerType !== 'mouse');
  }, { capture: true });
  st.addEventListener('pointermove', (e) => {
    if (!on || (e.pointerType !== 'mouse' && !touching)) return;
    const pg = pgAt(e);
    if (pg) draw(pg, e.clientX, e.clientY, e.pointerType !== 'mouse');
    else $('#loupe').hidden = true;
  });
  const end = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') {
      touching = false;
      $('#loupe').hidden = true;
    }
  };
  st.addEventListener('pointerup', end);
  st.addEventListener('pointercancel', end);
  st.addEventListener('pointerleave', () => {
    if (!touching) $('#loupe').hidden = true;
  });
}
