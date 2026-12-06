import { GlobalWorkerOptions, TextLayer, getDocument } from 'pdfjs-dist';
import type { TextContent } from 'pdfjs-dist/types/src/display/api';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { S } from '../state';

// pdf.js は普通に Web Worker で動かす
GlobalWorkerOptions.workerSrc = workerUrl;

const base = import.meta.env.BASE_URL;

/** PDFを開く。日本語のPDFで必要な CMap・標準フォント・画像デコーダは自前で配信する（オフラインでも開ける） */
export const openPdf = (data: Uint8Array) =>
  getDocument({
    data,
    cMapUrl: base + 'pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: base + 'pdfjs/standard_fonts/',
    wasmUrl: base + 'pdfjs/wasm/',
    iccUrl: base + 'pdfjs/iccs/',
  }).promise;

export { TextLayer };

const textCache = new Map<number, Promise<TextContent>>();
export const clearTextCache = () => textCache.clear();

export function textOf(p: number) {
  if (!textCache.has(p))
    textCache.set(
      p,
      S.pdf!.getPage(p)
        .then((pg) => pg.getTextContent())
        .catch(() => ({ items: [], styles: {}, lang: null }) as unknown as TextContent),
    );
  return textCache.get(p)!;
}

export const hasText = (tc: TextContent) => tc.items.some((i) => 'str' in i && i.str && i.str.trim());

/** PDFに埋め込まれた文字（改行つき） */
export async function pdfText(p: number) {
  const tc = await textOf(p);
  let s = '';
  for (const i of tc.items) {
    if (!('str' in i)) continue;
    s += i.str || '';
    if (i.hasEOL) s += '\n';
  }
  return s.trim();
}

/** そのページの文字。PDFに文字がなければ文字認識の結果 */
export const pageText = async (p: number) => (await pdfText(p)) || S.ann[p]?.ocr || '';

/** 目次の行き先をページ番号にする */
export async function destPage(d: unknown): Promise<number | null> {
  try {
    const pdf = S.pdf!;
    if (typeof d === 'string') d = await pdf.getDestination(d);
    if (!Array.isArray(d)) return null;
    const r = d[0];
    return typeof r === 'object' && r ? (await pdf.getPageIndex(r)) + 1 : Number.isInteger(r) ? r + 1 : null;
  } catch {
    return null;
  }
}
