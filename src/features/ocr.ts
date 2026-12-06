import Tesseract from 'tesseract.js';
import { G, S } from '../state';
import type { OcrWord } from '../types';
import { r4 } from '../util';
import { saveMeta, savePage } from '../store/save';
import { cleanJa, needSpace } from '../core/text';
import { isJunk, sauvola } from '../core/binarize';
import { A_, refresh } from './annotations';
import { ndlRecognize } from '../ocr/ndl/client';

type Worker = Tesseract.Worker;

/* ---------- 端末内の文字認識（無料・オフライン）。エンジンは2つ ----------
   高精度：NDLOCR-Lite（国立国会図書館。日本語の印刷物・縦書きに強い。初回にモデルをダウンロード）
   標準　：tesseract.js（英語に強い・軽い。辞書はアプリに入っているので最初からオフラインで動く） */

/** ndl = 高精度（日本語）、en = 英語の本（tesseract の英語だけの辞書）、tess = 日英まじり（tesseract の日本語＋英語） */
export type OcrEngine = 'ndl' | 'en' | 'tess';
/** auto = 最初のページで英語の本か日本語の本かを見分けて、その本に合うものを覚える */
export type OcrChoice = OcrEngine | 'auto';
/** その本で決まったもの → 全体で選んだもの → 自動 */
export const engine = (): OcrChoice => S.view.ocr || G.ocrEngine || 'auto';
type TessLang = 'jpn+eng' | 'eng';
const langOf = (e: OcrEngine): TessLang => (e === 'en' ? 'eng' : 'jpn+eng');

/* ---- tesseract.js ---- */

/** 認識の設定。scripts/ocr-bench.mjs で、拡大（3000px）やパラメータ調整は精度が上がらないことを確かめた */
export const TESS = {
  /** ページを描く大きさ（長い辺の px） */
  longSide: 2000,
  /** この信頼度より低い単語は捨てる */
  minConf: 25,
  /** 影・色付きの背景をならしてから読む（試したが、ゴミが増えて差し引きで良くならなかったので使わない） */
  binarize: false,
  /** 端の影やリングなど、ゴミっぽい単語を捨てる */
  junk: true,
};
export type TessOpt = typeof TESS;

const tessP = new Map<TessLang, Promise<Worker>>();
let onProgress: ((msg: string) => void) | null = null;

export function getTess(lang: TessLang = 'jpn+eng') {
  if (!tessP.has(lang))
    tessP.set(lang, (async () => {
      const base = new URL(import.meta.env.BASE_URL + 'tess/', location.href).href;
      const w = await Tesseract.createWorker(lang.split('+'), 1 /* OEM.LSTM_ONLY */, {
        workerPath: base + 'worker.min.js',
        corePath: base + 'core/',
        langPath: base + 'lang',
        gzip: true,
        workerBlobURL: false,
        logger: (m: { status: string; progress: number }) => {
          if (m.status === 'recognizing text') onProgress?.(`読み取り中… ${Math.round((m.progress || 0) * 100)}%`);
          else if (m.status) onProgress?.('準備中（初回だけ辞書を読み込みます）…');
        },
      });
      return w;
    })().catch((e) => {
      tessP.delete(lang);
      throw e;
    }));
  return tessP.get(lang)!;
}

type TBlock = { paragraphs?: { lines?: { words?: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[] }[] };

/** tesseract で canvas を認識して、単語（0〜1の位置）とテキストを返す */
export async function tessCanvas(c: HTMLCanvasElement, opt: TessOpt = TESS, lang: TessLang = 'jpn+eng') {
  const w = await getTess(lang);
  let src = c;
  if (opt.binarize) {
    const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
    src = document.createElement('canvas');
    src.width = c.width;
    src.height = c.height;
    src.getContext('2d')!.putImageData(new ImageData(sauvola(d.data, c.width, c.height), c.width, c.height), 0, 0);
  }
  const { data } = await w.recognize(src, {}, { blocks: true, text: true });
  const words: OcrWord[] = [];
  const out: string[] = [];
  // 読めた単語の自信の平均（文字数で重み付け）。英語の本かどうかの見分けに使う
  let confSum = 0;
  let confN = 0;
  for (const b of (data.blocks || []) as TBlock[]) {
    for (const pa of b.paragraphs || []) {
      for (const ln of pa.lines || []) {
        const lw: OcrWord[] = [];
        let str = '';
        for (const wd of ln.words || []) {
          const t = cleanJa((wd.text || '').trim());
          const cf = wd.confidence ?? 100;
          if (!t || cf < opt.minConf || (opt.junk && isJunk(t, cf))) continue;
          confSum += cf * t.length;
          confN += t.length;
          const bb = wd.bbox;
          lw.push([r4(bb.x0 / c.width), r4(bb.y0 / c.height), r4((bb.x1 - bb.x0) / c.width), r4((bb.y1 - bb.y0) / c.height), t]);
          str += (str && needSpace(str, t) ? ' ' : '') + t;
        }
        if (lw.length) {
          lw[lw.length - 1][5] = 1;
          words.push(...lw);
          out.push(str);
        }
      }
      out.push('');
    }
  }
  return { words, text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim(), conf: confN ? confSum / confN : 0 };
}

/* ---- NDLOCR-Lite ---- */

/** NDLOCR で canvas を認識する。行ごとに1つの「単語」として返す（縦書きは印を付ける） */
export async function ndlCanvas(c: HTMLCanvasElement, progress?: (m: string) => void) {
  const img = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
  const { lines, text } = await ndlRecognize({ data: img.data, width: img.width, height: img.height }, progress);
  const words: OcrWord[] = lines.map((l) => {
    const w: OcrWord = [r4(l.x / c.width), r4(l.y / c.height), r4(l.width / c.width), r4(l.height / c.height), l.text, 1];
    if (l.vertical) w[6] = 1;
    return w;
  });
  return { words, text };
}

/** ページを白地の canvas に描く */
export async function renderPage(p: number, longSide: number) {
  const page = await S.pdf!.getPage(p);
  const v1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: longSide / Math.max(v1.width, v1.height) });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  await page.render({ canvas: c, viewport: vp }).promise;
  return c;
}

/** ページを認識して、単語の位置（0〜1）とテキストを保存する。見つかった単語（行）の数を返す */
export async function localOcr(p: number, progress?: (msg: string) => void, choice: OcrChoice = engine()) {
  onProgress = progress || null;
  try {
    let eng: OcrEngine = choice === 'auto' ? 'en' : choice;
    let res: { words: OcrWord[]; text: string } | null = null;
    if (choice === 'auto') {
      // まず英語として読んでみる。英文として自信を持って読めたら英語の本、そうでなければ高精度（日本語）で読み直す
      progress?.('どの言語の本か調べています…');
      await getTess('eng');
      const r = await tessCanvas(await renderPage(p, TESS.longSide), TESS, 'eng');
      const latin = (r.text.match(/[A-Za-z]/g) || []).length;
      if (latin > 80 && r.conf >= 75) res = r;
      else eng = 'ndl';
      S.view.ocr = eng;
      saveMeta();
    }
    res ??=
      eng === 'ndl'
        ? await ndlCanvas(await renderPage(p, 2000), progress)
        : await (async () => {
            progress?.('準備中…');
            await getTess(langOf(eng));
            return tessCanvas(await renderPage(p, TESS.longSide), TESS, langOf(eng));
          })();
    const a = A_(p);
    a.w = res.words;
    a.ocr = res.text;
    savePage(p);
    refresh(p);
    return res.words.length;
  } finally {
    onProgress = null;
  }
}
