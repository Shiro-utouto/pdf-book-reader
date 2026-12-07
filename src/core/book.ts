import { G, S } from '../state';
import { $, reduced } from '../util';
import { buildSeq, computeLayout, pagesIn, sideOf, spreadAt } from './layout';
import { TextLayer, hasText, textOf } from './pdf';
import { PageFlip } from '../vendor/page-flip.js';
import { drawAnn, markHits } from '../features/annotations';
import { bmState } from '../features/bookmarks';
import { renderToc } from '../features/toc';
import { renderPanel } from '../features/panel';
import { saveMeta, setSt } from '../store/save';
import { markThumbs } from '../features/thumbs';

/* ---------- 並び（ページと白紙） ---------- */

let posMap = new Map<number, number>();

/** 白紙の設定が変わったら並びを作り直す */
export function rebuildSeq() {
  S.seq = buildSeq(S.N, S.view.blanks);
  posMap = new Map(S.seq.map((x, i) => [x, i + 1]));
}
const posOf = (p: number) => posMap.get(Math.min(Math.max(1, p), S.N)) || 1;
const spreadPosOf = (pos: number) => spreadAt(pos, S.seq.length, S.L.spread, S.view.cover);

/** 見開きでの左右（位置で決める）。1ページ表示なら C */
type Side = 'L' | 'R' | 'C';
function sideMapPos(poss: number[]): Partial<Record<Side, number | null>> {
  if (!S.L.spread) return { C: poss[0] };
  const m: Partial<Record<Side, number | null>> = { L: null, R: null };
  for (const i of poss) m[sideOf(i, S.view.cover, S.view.rtl)] = i;
  return m;
}

/** 白紙を入れる（そのページの前に） */
export function insertBlank(before: number) {
  S.view.blanks = [...(S.view.blanks || []), before];
  afterBlankChange();
}
export function removeBlank(before: number) {
  const bs = S.view.blanks || [];
  const i = bs.indexOf(before);
  if (i >= 0) bs.splice(i, 1);
  afterBlankChange();
}
export function setBlanks(bs: number[]) {
  S.view.blanks = [...bs];
  afterBlankChange();
}
function afterBlankChange() {
  rebuildSeq();
  saveMeta();
  buildBook();
}

/* ---------- レイアウトと描画 ---------- */

function layout() {
  const st = $('#stage');
  // 周りの余白は CSS から読む（決め打ちにすると、余白を変えたときに本がはみ出して端が切れる）
  const cs = getComputedStyle(st);
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  // 小数点以下の丸めで 1px はみ出してスクロールバーが出ないよう、2px 余裕をみる
  S.L = computeLayout(st.clientWidth - padX - 2, st.clientHeight - padY - 2, S.view.mode, S.A, G.zoom);
}

/** 描画済みのページを最大16枚まで使い回す */
const elCache = new Map<string, Promise<HTMLElement>>();
export const clearElCache = () => elCache.clear();

export function buildBook() {
  if (!S.pdf) return;
  // めくっている（移動している）最中に作り直すと、移動前のページに戻ってしまう。終わってから作り直す
  if (turning) {
    rebuildPending = true;
    return;
  }
  if (S.seq.length === 0) rebuildSeq();
  layout();
  const bk = $('#book');
  const { L } = S;
  elCache.clear();
  bk.className = 'book' + (L.spread ? ' spread' : '');
  bk.style.width = L.w * (L.spread ? 2 : 1) + 'px';
  bk.style.height = L.h + 'px';
  bk.innerHTML = L.spread
    ? `<div class="slot L" style="width:${L.w}px;height:${L.h}px"></div><div class="slot R" style="width:${L.w}px;height:${L.h}px"></div>`
    : `<div class="slot C" style="width:${L.w}px;height:${L.h}px"></div>`;
  S.spreadPos = [];
  goPos(posOf(S.cur), false);
  edgeLabels();
}

/** 並びの要素（ページ or 白紙）の表示用の要素 */
function itemEl(x: number): Promise<HTMLElement> {
  return x > 0 ? getEl(x) : Promise.resolve(blankEl(-x));
}

function blankEl(before: number) {
  const el = document.createElement('div');
  el.className = 'pg blank';
  el.dataset.b = String(before);
  const w = Math.min(S.L.w, S.L.h * S.A);
  el.style.width = w + 'px';
  el.style.height = w / S.A + 'px';
  el.innerHTML = `<div class="bk-lbl"><span>白紙（見開きの調整用）</span><button class="btn bk-rm" data-b="${before}">この白紙を取る</button></div>`;
  return el;
}

export function getEl(p: number): Promise<HTMLElement> {
  const key = p + '|' + S.L.w + '|' + S.L.h;
  let pr = elCache.get(key);
  if (!pr) {
    pr = makeEl(p);
    elCache.set(key, pr);
    if (elCache.size > 16) {
      for (const k of elCache.keys()) {
        if (k === key) continue;
        elCache.delete(k);
        if (elCache.size <= 12) break;
      }
    }
  }
  // 同じ要素は2か所に置けないので、表示中ならもう1枚作る
  return pr.then((el) => (el.isConnected ? makeEl(p) : (drawAnn(el), el)));
}

/** canvas が大きくなりすぎないようにする（拡大したときのメモリ対策） */
const MAX_PIXELS = 16e6;

async function makeEl(p: number) {
  const doc = S.pdf!;
  const page = await doc.getPage(p);
  const v1 = page.getViewport({ scale: 1 });
  const s = Math.min(S.L.w / v1.width, S.L.h / v1.height);
  const vp = page.getViewport({ scale: s });
  const el = document.createElement('div');
  el.className = 'pg';
  el.dataset.p = String(p);
  el.style.width = vp.width + 'px';
  el.style.height = vp.height + 'px';
  el.style.setProperty('--total-scale-factor', String(s));
  el.style.setProperty('--pw', vp.width + 'px');
  const c = document.createElement('canvas');
  let r = Math.min(devicePixelRatio || 1, 2);
  if (vp.width * vp.height * r * r > MAX_PIXELS) r = Math.sqrt(MAX_PIXELS / (vp.width * vp.height));
  c.width = Math.floor(vp.width * r);
  c.height = Math.floor(vp.height * r);
  el.append(c);
  el.insertAdjacentHTML('beforeend', '<div class="mk"></div><div class="textLayer"></div><div class="nt"></div><button class="rib" aria-label="しおり"></button>');
  await page.render({ canvas: c, viewport: page.getViewport({ scale: s * r }) }).promise;
  const tc = await textOf(p);
  const has = hasText(tc);
  el.classList.toggle('notext', !has);
  el.dataset.pdftext = has ? '1' : '0';
  if (has)
    try {
      const tl = el.querySelector<HTMLElement>('.textLayer')!;
      await new TextLayer({ textContentSource: tc, container: tl, viewport: vp }).render();
      tl.style.width = vp.width + 'px';
      tl.style.height = vp.height + 'px';
    } catch (e) {
      console.warn(e);
    }
  markHits(el);
  drawAnn(el);
  return el;
}

type ElMap = Partial<Record<Side, HTMLElement | null>>;

function place(map: ElMap) {
  const bk = $('#book');
  for (const k in map) {
    const sl = bk.querySelector('.slot.' + k);
    const el = map[k as Side];
    if (sl) sl.replaceChildren(...(el ? [el] : []));
  }
}

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)));

/* ---------- ページめくり（StPageFlip で紙の角からめくる） ----------
   めくる間だけ、今の見開きと次の見開きの4枚（1ページ表示なら2枚）で小さな本を作り、
   StPageFlip にめくらせる。終わったら普段の表示に戻す。 */
async function curl(fwd: boolean, map: ElMap) {
  const bk = $('#book');
  const spread = S.L.spread;
  const slot = (k: Side) => bk.querySelector<HTMLElement>('.slot.' + k);
  const cur: ElMap = spread
    ? { L: slot('L')?.firstElementChild as HTMLElement | null, R: slot('R')?.firstElementChild as HTMLElement | null }
    : { C: slot('C')?.firstElementChild as HTMLElement | null };
  // 行き先が画面の右側にあるなら右から左へめくる（左綴じで進む・右綴じで戻る）
  const destAfter = fwd !== S.view.rtl;
  const originals = new Map<string, HTMLCanvasElement>();
  const wrap = (el?: HTMLElement | null) => {
    const w = document.createElement('div');
    w.className = 'pf-page' + (el ? '' : ' pf-empty');
    const inner = document.createElement('div');
    inner.className = 'pf-in';
    if (el) {
      inner.append(el);
      const c = el.querySelector('canvas');
      if (c && el.dataset.p) originals.set(el.dataset.p, c);
    }
    w.append(inner);
    return w;
  };
  let items: HTMLElement[];
  let start: number;
  if (spread) {
    const a = [wrap(cur.L), wrap(cur.R)];
    const b = [wrap(map.L), wrap(map.R)];
    items = destAfter ? [...a, ...b] : [...b, ...a];
    start = destAfter ? 0 : 2;
  } else {
    const a = wrap(cur.C);
    const b = wrap(map.C);
    items = destAfter ? [a, b] : [b, a];
    start = destAfter ? 0 : 1;
  }
  const host = document.createElement('div');
  host.className = 'pf-host' + (spread ? '' : ' portrait');
  bk.append(host);
  bk.classList.add('turning');
  const pf = new PageFlip(host, {
    width: S.L.w,
    height: S.L.h,
    size: 'fixed',
    autoSize: false,
    usePortrait: !spread,
    showCover: false,
    drawShadow: true,
    maxShadowOpacity: 0.55,
    flippingTime: 750,
    useMouseEvents: false,
    showPageCorners: false,
    mobileScrollSupport: false,
    startPage: start,
    startZIndex: 1,
  });
  try {
    pf.loadFromHTML(items);
    const done = new Promise<void>((res) => {
      pf.on('flip', () => res());
      setTimeout(res, 2500);
    });
    await nextFrame();
    if (destAfter) pf.flipNext('bottom');
    else pf.flipPrev('bottom');
    // 1ページ表示では、めくる紙が今のページの「コピー」になる。canvas はコピーすると白紙になるので描き写す
    const copyCanvases = () => {
      for (const c of host.querySelectorAll<HTMLCanvasElement>('canvas')) {
        const p = c.closest<HTMLElement>('.pg')?.dataset.p;
        const o = p ? originals.get(p) : undefined;
        if (o && o !== c && !c.dataset.copied) {
          c.getContext('2d')!.drawImage(o, 0, 0);
          c.dataset.copied = '1';
        }
      }
    };
    copyCanvases();
    await nextFrame();
    copyCanvases();
    await done;
  } finally {
    pf.destroy();
    host.remove();
    bk.classList.remove('turning');
  }
}

/* めくっている間は次の操作を待たせる */
let turning = false;
let rebuildPending = false;
let queued: [number, boolean] | null = null;
let inflight: number[] | null = null;
let idle: Promise<void> = Promise.resolve();

/** ページ番号へ移動 */
export const go = (p: number, anim = true) => goPos(posOf(Math.round(+p) || 1), anim);

/** 並びの位置へ移動 */
export async function goPos(t: number, anim = true): Promise<void> {
  if (!S.pdf) return;
  t = Math.min(Math.max(1, Math.round(t) || 1), S.seq.length);
  const ns = spreadPosOf(t);
  if (S.spreadPos.length && ns[0] === S.spreadPos[0]) {
    afterNav();
    return;
  }
  if (turning) {
    queued = [t, anim];
    return idle;
  }
  turning = true;
  inflight = ns;
  let done!: () => void;
  idle = new Promise((r) => (done = r));
  try {
    const from = S.spreadPos;
    const dir = from.length ? (ns[0] > from[0] ? 1 : -1) : 0;
    const els = await Promise.all(ns.map((i) => itemEl(S.seq[i - 1])));
    const sm = sideMapPos(ns);
    const map: ElMap = {};
    for (const k in sm) {
      const i = sm[k as Side];
      map[k as Side] = i ? els[ns.indexOf(i)] : null;
    }
    const near = from.length && Math.abs(ns[0] - from[0]) <= 2 * (S.L.spread ? 2 : 1);
    if (anim && G.anim && !reduced() && dir && near) {
      try {
        await curl(dir > 0, map);
      } catch (e) {
        console.warn('めくりのアニメに失敗', e);
      }
    }
    place(map);
    S.spreadPos = ns;
    afterNav();
  } catch (e) {
    console.error(e);
  } finally {
    turning = false;
    inflight = null;
    if (rebuildPending) {
      // 移動中に画面の大きさなどが変わっていたら、移動先のページで作り直す（続きの操作はそのあと）
      rebuildPending = false;
      buildBook();
    }
    if (queued) {
      const q = queued;
      queued = null;
      goPos(...q).then(done);
    } else done();
  }
}

/** めくっている最中・待っている間に続けて押されたら、その行き先から数える（押した回数だけ進む） */
const target = () => (queued ? spreadPosOf(queued[0]) : turning && inflight ? inflight : S.spreadPos.length ? S.spreadPos : [posOf(S.cur)]);
export const next = () => {
  const t = target();
  return goPos(t[t.length - 1] + 1);
};
export const prev = () => goPos(target()[0] - 1);
/** 画面の左・右に進む（右綴じでは逆） */
export const goLeft = () => (S.view.rtl ? next() : prev());
export const goRight = () => (S.view.rtl ? prev() : next());

function afterNav() {
  const { N } = S;
  const pages = pagesIn(S.seq, S.spreadPos);
  S.curSpread = pages;
  if (pages.length) S.cur = pages[0];
  else {
    // 白紙だけの見開き：次のページ（なければ前のページ）
    const after = S.seq.slice(S.spreadPos[0]).find((x) => x > 0);
    S.cur = after || [...S.seq.slice(0, S.spreadPos[0] - 1)].reverse().find((x) => x > 0) || 1;
  }
  const last = pages[pages.length - 1] || S.cur;
  ($('#pIn') as HTMLInputElement).value = pages.length > 1 ? `${pages[0]}-${last}` : String(S.cur);
  ($('#rng') as HTMLInputElement).value = String(S.cur);
  document.body.dataset.page = String(S.cur);
  bmState();
  S.meta.last = S.cur;
  if (!$('#p-toc').hidden) renderToc();
  saveMeta();
  if (S.pdf) setSt(`${Math.round((last / N) * 100)}%`);
  if ($('#app').classList.contains('po')) renderPanel();
  markThumbs();
  $('#rng').style.setProperty('--p', String(N > 1 ? (S.cur - 1) / (N - 1) : 0));
  // 前後の見開きを先に描いておく
  const sp = S.spreadPos;
  for (const t of [sp[sp.length - 1] + 1, sp[0] - 1])
    if (t >= 1 && t <= S.seq.length) for (const i of spreadPosOf(t)) if (S.seq[i - 1] > 0) getEl(S.seq[i - 1]);
}

export function edgeLabels() {
  const l = S.view.rtl ? '次のページ' : '前のページ';
  const r = S.view.rtl ? '前のページ' : '次のページ';
  $('#eL').ariaLabel = l;
  $('#eR').ariaLabel = r;
}

/** 画面の大きさが変わったら作り直す */
export function watchResize() {
  let rsT: ReturnType<typeof setTimeout>;
  new ResizeObserver(() => {
    clearTimeout(rsT);
    rsT = setTimeout(() => {
      if (!S.pdf) return;
      const o = S.L;
      layout();
      if (o.w !== S.L.w || o.h !== S.L.h || o.spread !== S.L.spread) buildBook();
    }, 150);
  }).observe($('#stage'));
}
