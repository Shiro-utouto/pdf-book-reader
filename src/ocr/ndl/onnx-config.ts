/**
 * ONNX Runtime Web（WASM・CPU）の設定
 * ndlocrlite-web の onnx-config.ts / ort-wasm.ts をもとに、このアプリ用に1つにまとめたもの。
 * GitHub Pages では COOP/COEP ヘッダーを付けられず、マルチスレッドが使えないため、1スレッドで動かす。
 */
import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

ort.env.wasm.wasmPaths = { wasm: wasmUrl };
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.logLevel = 'warning';

export type OrtModule = typeof ort;
export const getOrt = (): OrtModule => ort;

export async function createSession(modelData: ArrayBuffer | Uint8Array, options: Partial<ort.InferenceSession.SessionOptions> = {}) {
  const data = modelData instanceof Uint8Array ? modelData : new Uint8Array(modelData);
  return ort.InferenceSession.create(data, {
    executionProviders: ['wasm'],
    logSeverityLevel: 4,
    graphOptimizationLevel: 'basic',
    enableCpuMemArena: false,
    enableMemPattern: false,
    ...options,
  });
}
