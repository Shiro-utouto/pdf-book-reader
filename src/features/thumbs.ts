import { S } from '../state';
import { $, $$, esc } from '../util';
import { go } from '../core/book';
import { getBm } from './bookmarks';
import { closeSideNarrow } from './side';

/* ---------- ページの縮小画像（ページ一覧・スライダーの見本・本棚の表紙） ---------- */

const cache = new Map<number, Promise<string>>();
let book = '';

/** 本が変わったら作り直す */
export function resetThumbs() {
  for (const p of cache.values()) p.then((u) => URL.revokeObjectURL(u)).catch(() => {});
  cache.clear();
  book = S.fp;
  $('#thumbs').innerHTML = '';
}

/** ページの縮小画像（object URL）。幅 w の CSS px */
export function thumb(p: number, w = 150): Promise<string> {
  if (book !== S.fp) resetThumbs();
  let pr = cache.get(p);
  if (!pr) {
    pr = (async () => {
      const page = await S.pdf!.getPage(p);
      const v1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: (w * Math.min(devicePixelRatio || 1, 2)) / v1.width });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      const x = c.getContext('2d')!;
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      await page.render({ canvas: c, viewport: vp }).promise;
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.8));
      return URL.createObjectURL(blob!);
    })();
    cache.set(p, pr);
    pr.catch(() => cache.delete(p));
  }
  return pr;
}

/** 本棚の表紙用：1ページ目の小さな画像（data URL） */
export async function coverDataUrl(w = 96) {
  const page = await S.pdf!.getPage(1);
  const v1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: (w * 2) / v1.width });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, viewport: vp }).promise;
  return c.toDataURL('image/jpeg', 0.75);
}

/* ---- ページ一覧 ---- */

let io: IntersectionObserver | null = null;

export function renderThumbs() {
  const box = $('#thumbs');
  if (!S.pdf) {
    box.innerHTML = '<p class="emp">本を開くと、ページの一覧がここに出ます。</p>';
    return;
  }
  if (box.dataset.fp !== S.fp || box.childElementCount !== S.N) {
    box.dataset.fp = S.fp;
    box.innerHTML = Array.from({ length: S.N }, (_, i) => {
      const p = i + 1;
      return `<button class="th" data-p="${p}" aria-label="p.${p} へ"><span class="th-img" style="aspect-ratio:${S.A}"><img alt="" decoding="async"></span><span class="th-n">${p}</span></button>`;
    }).join('');
    io?.disconnect();
    io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          const b = e.target as HTMLElement;
          io!.unobserve(b);
          thumb(+b.dataset.p!).then((u) => {
            const img = b.querySelector('img')!;
            img.src = u;
            img.onload = () => b.classList.add('ok');
          });
        }
      },
      { root: box.closest('.pane'), rootMargin: '300px' },
    );
    box.querySelectorAll('.th').forEach((b) => io!.observe(b));
  }
  markThumbs();
}

/** 今のページ・しおり・書き込みの印を付け直す */
export function markThumbs() {
  const box = $('#thumbs');
  if ($('#p-pages').hidden || !box.childElementCount) return;
  for (const b of $$('#thumbs .th')) {
    const p = +b.dataset.p!;
    const a = S.ann[p];
    b.classList.toggle('cur', S.curSpread.includes(p));
    b.classList.toggle('bm', !!getBm(p));
    b.classList.toggle('has', !!(a && (a.marks.length || a.notes.length)));
  }
  box.querySelector('.th.cur')?.scrollIntoView({ block: 'nearest' });
}

/* ---- スライダーの見本 ---- */

function initPeek() {
  const rng = $<HTMLInputElement>('#rng');
  const peek = $('#peek');
  const show = (p: number, x: number) => {
    if (!S.pdf) return;
    const r = rng.getBoundingClientRect();
    peek.hidden = false;
    peek.style.left = Math.min(Math.max(x - r.left, 50), r.width - 50) + 'px';
    peek.querySelector('b')!.textContent = `p.${p}`;
    const img = peek.querySelector('img')!;
    img.dataset.p = String(p);
    thumb(p).then((u) => {
      if (img.dataset.p === String(p)) img.src = u;
    });
  };
  const pageAt = (x: number) => {
    const r = rng.getBoundingClientRect();
    return Math.min(S.N, Math.max(1, Math.round(1 + ((x - r.left) / r.width) * (S.N - 1))));
  };
  rng.addEventListener('pointermove', (e) => show(pageAt(e.clientX), e.clientX));
  rng.addEventListener('pointerleave', () => (peek.hidden = true));
  rng.addEventListener('input', () => {
    const r = rng.getBoundingClientRect();
    const p = +rng.value;
    show(p, r.left + ((p - 1) / Math.max(1, S.N - 1)) * r.width);
  });
  rng.addEventListener('change', () => setTimeout(() => (peek.hidden = true), 400));
}

export function initThumbs() {
  $('#thumbs').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.th');
    if (!b) return;
    go(+b.dataset.p!, false);
    closeSideNarrow();
  });
  initPeek();
}

export const coverImg = (src?: string) => (src ? `<img class="cover" src="${esc(src)}" alt="">` : `<span class="cover blank"></span>`);
