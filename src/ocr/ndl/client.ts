/** メインスレッドから NDLOCR-Lite の Worker を使うための窓口 */
import type { NdlIn, NdlLine, NdlOut } from './ndl.worker';
import { hasModels, modelsFor, MODEL_MB } from './models';
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

export type { NdlLine };
export type NdlProgress = (msg: string, p?: number) => void;

/** タブレット・スマホでは軽い構成（約85MB）、PCは本家と同じ構成（約160MB） */
export const lightMode = () => matchMedia('(pointer:coarse)').matches || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
export const ndlSizeMB = () => modelsFor(lightMode()).reduce((a, k) => a + MODEL_MB[k], 0);
export const ndlReady = () => hasModels(modelsFor(lightMode()));

let worker: Worker | null = null;
let readyP: Promise<void> | null = null;
let seq = 0;
const waiting = new Map<number, { res: (v: { lines: NdlLine[]; text: string }) => void; rej: (e: Error) => void }>();
let progress: NdlProgress | null = null;

function onMsg(e: MessageEvent<NdlOut>) {
  const m = e.data;
  if (m.type === 'progress') {
    const label =
      m.stage === 'download'
        ? `高精度モデルをダウンロード中… ${Math.round((m.loadedMB || 0))}MB / ${Math.round(m.totalMB || 0)}MB（初回だけ）`
        : m.stage === 'prepare'
          ? '高精度モデルを準備中…'
          : m.stage === 'layout'
            ? '文字の場所を探しています…'
            : `読み取り中… ${Math.round(m.p * 100)}%`;
    progress?.(label, m.p);
  } else if (m.type === 'result') {
    waiting.get(m.id)?.res({ lines: m.lines, text: m.text });
    waiting.delete(m.id);
  } else if (m.type === 'error') {
    const err = new Error(m.error);
    if (m.id !== undefined) {
      waiting.get(m.id)?.rej(err);
      waiting.delete(m.id);
    } else {
      for (const w of waiting.values()) w.rej(err);
      waiting.clear();
      initReject?.(err);
    }
  } else if (m.type === 'ready') initResolve?.();
}
let initResolve: (() => void) | null = null;
let initReject: ((e: Error) => void) | null = null;

/** モデルを用意する（無ければダウンロード）。何度呼んでもよい */
export function ensureNdl(onProgress?: NdlProgress) {
  progress = onProgress || progress;
  if (!readyP) {
    worker = new Worker(new URL('./ndl.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = onMsg;
    readyP = new Promise<void>((res, rej) => {
      initResolve = res;
      initReject = rej;
    });
    readyP.catch(() => {
      worker?.terminate();
      worker = null;
      readyP = null;
    });
    // ONNX Runtime の wasm もオフライン用に保存されるよう、先に一度取っておく
    fetch(ortWasmUrl).catch(() => undefined);
    worker.postMessage({ type: 'init', light: lightMode() } satisfies NdlIn);
  }
  return readyP;
}

/** 画像（RGBA）を認識する。座標は画像の px */
export async function ndlRecognize(image: { data: Uint8ClampedArray; width: number; height: number }, onProgress?: NdlProgress) {
  await ensureNdl(onProgress);
  progress = onProgress || progress;
  const id = ++seq;
  return new Promise<{ lines: NdlLine[]; text: string }>((res, rej) => {
    waiting.set(id, { res, rej });
    worker!.postMessage({ type: 'ocr', id, image } satisfies NdlIn, [image.data.buffer]);
  });
}
