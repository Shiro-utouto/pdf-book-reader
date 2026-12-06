import type { ViewMode } from '../types';

/* 見開きの組み方（画面に依存しない計算だけ。単体テストあり） */

export type Layout = { spread: boolean; w: number; h: number };

/** 画面の大きさから、見開きにするか・1ページの大きさを決める */
export function computeLayout(W: number, H: number, mode: ViewMode, A: number, zoom: number): Layout {
  const sp = mode === 'spread' || (mode === 'auto' && W > H * 1.15 && W >= 760);
  const n = sp ? 2 : 1;
  const h = Math.max(120, Math.min(H, W / n / A)) * zoom;
  return { spread: sp, h: Math.floor(h), w: Math.floor(h * A) };
}

/** p を含む見開き（1ページ表示なら [p]） */
export function spreadOf(p: number, N: number, spread: boolean, cover: boolean): number[] {
  p = Math.min(Math.max(1, p), N);
  if (!spread) return [p];
  if (cover) {
    if (p === 1) return [1];
    const s = p % 2 === 0 ? p : p - 1;
    return s + 1 <= N ? [s, s + 1] : [s];
  }
  const s = p % 2 === 1 ? p : p - 1;
  return s + 1 <= N ? [s, s + 1] : [s];
}

/** 見開きでの左右。表紙単独なら偶数ページが左（左綴じ）。右綴じなら入れ替える */
export function sideOf(p: number, cover: boolean, rtl: boolean): 'L' | 'R' {
  let s: 'L' | 'R' = cover ? (p % 2 === 0 ? 'L' : 'R') : p % 2 === 1 ? 'L' : 'R';
  if (rtl) s = s === 'L' ? 'R' : 'L';
  return s;
}

export type SideMap = Partial<Record<'L' | 'R' | 'C', number | null>>;

export function sideMap(ns: number[], spread: boolean, cover: boolean, rtl: boolean): SideMap {
  if (!spread) return { C: ns[0] };
  const m: SideMap = { L: null, R: null };
  for (const p of ns) m[sideOf(p, cover, rtl)] = p;
  return m;
}

/* ---------- 白紙ページを含む「並び」 ----------
   見開きの組み合わせを調節するため、ページの間に白紙を入れられる。
   並びの要素は、正の数ならページ番号、負の数なら「そのページ（-x）の前に入れた白紙」。-(N+1) は最後の白紙。 */

export type SeqItem = number;

export function buildSeq(N: number, blanks: number[] = []): SeqItem[] {
  const bs = [...new Set(blanks)].filter((b) => b >= 1 && b <= N + 1).sort((a, b) => a - b);
  const out: SeqItem[] = [];
  let i = 0;
  for (let p = 1; p <= N + 1; p++) {
    while (i < bs.length && bs[i] === p) {
      out.push(-p);
      i++;
    }
    if (p <= N) out.push(p);
  }
  return out;
}

/** 並びの位置（1から）を含む見開きの位置 */
export const spreadAt = (pos: number, len: number, spread: boolean, cover: boolean) => spreadOf(pos, len, spread, cover);

/** 見開きの中の本物のページだけ */
export const pagesIn = (seq: SeqItem[], poss: number[]) => poss.map((i) => seq[i - 1]).filter((x) => x > 0);

/** 選択範囲の四角（割合）を、同じ行で隣り合うものごとに1つにまとめる */
export function mergeRects(rs: [number, number, number, number][]) {
  rs = rs.map((r) => r.slice() as [number, number, number, number]).sort((a, c) => a[1] - c[1] || a[0] - c[0]);
  const m: [number, number, number, number][] = [];
  for (const r of rs) {
    const l = m[m.length - 1];
    if (l && Math.abs(l[1] - r[1]) < Math.min(l[3], r[3]) * 0.6 && r[0] <= l[0] + l[2] + 0.012) {
      const x2 = Math.max(l[0] + l[2], r[0] + r[2]);
      const y1 = Math.min(l[1], r[1]);
      const y2 = Math.max(l[1] + l[3], r[1] + r[3]);
      l[0] = Math.min(l[0], r[0]);
      l[2] = x2 - l[0];
      l[1] = y1;
      l[3] = y2 - y1;
    } else m.push(r.slice() as [number, number, number, number]);
  }
  return m;
}
