import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Bookmark, PageAnn, Theme, TocItem, Tool, View } from './types';
import { COLORS } from './util';

/** 開いている本と画面の状態（モジュール間で共有する） */
export const S = {
  pdf: null as PDFDocumentProxy | null,
  fp: '',
  bookName: '',
  /** ページ数 */
  N: 0,
  /** 1ページ目の縦横比（幅/高さ） */
  A: 0.707,
  /** 今の見開きの最初のページ（白紙だけの見開きなら近くのページ） */
  cur: 1,
  /** 今見えているページ（白紙を除く） */
  curSpread: [] as number[],
  /** ページと白紙の並び（core/layout.ts の buildSeq） */
  seq: [] as number[],
  /** 今の見開きの、並びの中での位置（1から） */
  spreadPos: [] as number[],
  L: { spread: false, w: 0, h: 0 },
  view: { mode: 'auto', cover: true, rtl: false } as View,
  meta: { bookmarks: [] as Bookmark[], toc: null as TocItem[] | null, last: 1 },
  ann: {} as Record<number, PageAnn>,
  tool: 'select' as Tool,
  /** タッチ端末向け：Shift の代わりに範囲マーカーにする */
  rangeMode: false,
  findQ: '',
};

/** 全体の設定（localStorage hbr-g） */
export type Global = { theme: Theme; anim: boolean; zoom: number; color: string; notesCompact?: boolean; ocrEngine?: 'ndl' | 'en' | 'tess' };

export const LS = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem('hbr-' + k);
      return v ? JSON.parse(v) : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem('hbr-' + k, JSON.stringify(v));
    } catch {
      /* 保存できなくても動かす */
    }
  },
};

export const G: Global = Object.assign({ theme: 'light', anim: true, zoom: 1, color: COLORS[0] } as Global, LS.get('g', {}));
export const saveG = () => LS.set('g', G);

export const lastOf = () => S.curSpread[S.curSpread.length - 1] || S.cur;
