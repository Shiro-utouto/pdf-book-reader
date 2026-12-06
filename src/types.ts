/** 座標はすべてページに対する 0〜1 の割合 */
export type Rect = [x: number, y: number, w: number, h: number];
/** 端末OCRの単語（または行）と位置。6番目が 1 なら行末、7番目が 1 なら縦書きの行 */
export type OcrWord = [x: number, y: number, w: number, h: number, text: string, lineEnd?: 1, vertical?: 1];

export type Mark = { id: string; r: Rect[]; c: string; t: string };
export type Note = { id: string; x: number; y: number; c: string; t: string };
export type Bookmark = { p: number; t: number; c: string; n: string };
export type TocItem = { id: string; t: string; p: number; lv: number };
export type ViewMode = 'auto' | 'single' | 'spread';
/** blanks = 白紙を入れる位置（そのページの前。N+1 なら最後） */
export type View = { mode: ViewMode; cover: boolean; rtl: boolean; blanks?: number[]; ocr?: 'ndl' | 'en' | 'tess' };

/** 本ごとのメタ（IndexedDB kv: m:<fp>） */
export type BookMeta = {
  name: string;
  pages: number;
  last: number;
  bookmarks: Bookmark[];
  /** null = PDFの元の目次を使う */
  toc: TocItem[] | null;
  view: View;
  updated: number;
};

/** ページごとの書き込み（IndexedDB kv: p:<fp>:<page>） */
export type PageAnn = {
  p: number;
  marks: Mark[];
  notes: Note[];
  ocr: string;
  w: OcrWord[];
};

/** 本棚に置くPDF本体（IndexedDB books） */
/** cover = 1ページ目の小さな画像（data URL） */
export type ShelfBook = { fp: string; name: string; pages: number; blob: Blob; opened: number; cover?: string };

export type Tool = 'select' | 'mark' | 'note' | 'erase';
export type Theme = 'light' | 'sepia' | 'night';
