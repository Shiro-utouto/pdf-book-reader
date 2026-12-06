/**
 * NDLOCR-Lite を動かす Web Worker（レイアウト検出 → 行ごとの文字認識 → 読み順）
 * ndlocrlite-web（https://github.com/yuta1984/ndlocrlite-web, CC BY 4.0）の ocr.worker.ts をもとに、
 * このアプリ用に1つの Worker で完結するよう簡単にしたもの。
 */
import { LayoutDetector } from './layout-detector';
import { TextRecognizer, loadCharList, VERTICAL_RATIO } from './text-recognizer';
import { REC_MODELS, type RecModelKey } from './recognizer-config';
import { recognizeCascade, serialize } from './cascade';
import { assemblePage } from './assemble';
import { cropRGBA, type RGBAImage } from './image-ops';
import { loadModel, modelsFor } from './models';
import type { ModelKey } from './model-files';

export type NdlIn = { type: 'init'; light: boolean } | { type: 'ocr'; id: number; image: RGBAImage };
export type NdlLine = { x: number; y: number; width: number; height: number; text: string; vertical: boolean };
export type NdlOut =
  | { type: 'progress'; stage: 'download' | 'prepare' | 'layout' | 'recognize'; p: number; loadedMB?: number; totalMB?: number }
  | { type: 'ready' }
  | { type: 'result'; id: number; lines: NdlLine[]; text: string }
  | { type: 'error'; id?: number; error: string };

const post = (m: NdlOut) => self.postMessage(m);

let layout: LayoutDetector | null = null;
const recs = new Map<RecModelKey, TextRecognizer>();
let single = false;
let initP: Promise<void> | null = null;

function init(light: boolean) {
  if (!initP)
    initP = (async () => {
      single = light;
      const keys = modelsFor(light);
      const loaded: Record<string, [number, number]> = {};
      const report = () => {
        let a = 0;
        let t = 0;
        for (const [l, tt] of Object.values(loaded)) {
          a += l;
          t += tt;
        }
        post({ type: 'progress', stage: 'download', p: t ? a / t : 0, loadedMB: a / 1e6, totalMB: t / 1e6 });
      };
      // ダウンロードは並列、セッション作成は直列
      const datas = await Promise.all(
        keys.map((k) =>
          loadModel(k as ModelKey, (l, t) => {
            loaded[k] = [l, t];
            report();
          }),
        ),
      );
      post({ type: 'progress', stage: 'prepare', p: 0 });
      const charList = await loadCharList();
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === 'layout') {
          layout = new LayoutDetector();
          await layout.initialize(datas[i]);
        } else {
          const r = new TextRecognizer(REC_MODELS[k as RecModelKey].inputShape);
          await r.initialize(datas[i], charList);
          recs.set(k as RecModelKey, r);
        }
        post({ type: 'progress', stage: 'prepare', p: (i + 1) / keys.length });
      }
      post({ type: 'ready' });
    })().catch((e) => {
      initP = null;
      throw e;
    });
  return initP;
}

async function ocr(id: number, image: RGBAImage) {
  post({ type: 'progress', stage: 'layout', p: 0 });
  const { lines, blocks } = await layout!.detect(image);
  let done = 0;
  const recognize = serialize(async (model: RecModelKey, img: RGBAImage) => {
    const r = recs.get(single ? 'recognition100' : model)!;
    const text = (await r.recognizeCropped(img)).text;
    post({ type: 'progress', stage: 'recognize', p: ++done / Math.max(1, lines.length) });
    return text;
  });
  const texts = await recognizeCascade(
    lines.map((r) => ({ image: cropRGBA(image, r.x, r.y, r.width, r.height), charCountCategory: r.charCountCategory })),
    recognize,
    { useCategory: !single },
  );
  const page = assemblePage(lines, texts, blocks);
  const out: NdlLine[] = page.textBlocks
    .filter((b) => b.text)
    .map((b) => ({ x: b.x, y: b.y, width: b.width, height: b.height, text: b.text, vertical: b.height > b.width * VERTICAL_RATIO }));
  post({ type: 'result', id, lines: out, text: page.fullText });
}

let queue: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<NdlIn>) => {
  const m = e.data;
  queue = queue
    .then(async () => {
      if (m.type === 'init') await init(m.light);
      else if (m.type === 'ocr') {
        await init(single);
        await ocr(m.id, m.image);
      }
    })
    .catch((err) => post({ type: 'error', id: m.type === 'ocr' ? m.id : undefined, error: (err as Error)?.message || String(err) }));
};
