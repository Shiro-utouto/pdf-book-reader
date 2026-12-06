/**
 * NDLOCR-Lite のモデルを取ってきて、端末に保存する（Cache Storage）。
 * 一度保存すればオフラインでも使える。取ってきたら本家が公表している SHA-256 と照合する。
 */
import { MODEL_FILES, MODEL_SHA256, type ModelKey } from './model-files';

/** 本家リポジトリの 2.0.0 タグ（CORS 対応）。VITE_NDL_MODEL_BASE で変えられる */
export const MODEL_BASE = ((import.meta.env.VITE_NDL_MODEL_BASE as string | undefined) || 'https://raw.githubusercontent.com/ndl-lab/ndlocr-lite/2.0.0/src/model').replace(/\/$/, '');
const CACHE = 'ndl-models-v2';

export const modelUrl = (k: ModelKey) => `${MODEL_BASE}/${MODEL_FILES[k]}`;

/** おおよその大きさ（MB、進み具合の表示用） */
export const MODEL_MB: Record<ModelKey, number> = { layout: 40, recognition30: 36, recognition50: 37, recognition100: 43, table: 28 };

/** この端末で使うモデル。タブレット・スマホは軽く（レイアウト＋100文字用だけ）、PCは本家と同じ3段構え */
export function modelsFor(light: boolean): ModelKey[] {
  return light ? ['layout', 'recognition100'] : ['layout', 'recognition30', 'recognition50', 'recognition100'];
}

export async function hasModels(keys: ModelKey[]) {
  if (!('caches' in self)) return false;
  const c = await caches.open(CACHE);
  for (const k of keys) if (!(await c.match(modelUrl(k)))) return false;
  return true;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** モデルを読み込む（端末に無ければダウンロードして保存） */
export async function loadModel(k: ModelKey, onProgress?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  const url = modelUrl(k);
  const c = await caches.open(CACHE);
  const hit = await c.match(url);
  if (hit) {
    const buf = await hit.arrayBuffer();
    onProgress?.(buf.byteLength, buf.byteLength);
    return buf;
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`モデルを取得できませんでした（${res.status}）`);
  const total = Number(res.headers.get('content-length')) || MODEL_MB[k] * 1e6;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress?.(loaded, total);
  }
  const buf = new Uint8Array(loaded);
  let o = 0;
  for (const ch of chunks) {
    buf.set(ch, o);
    o += ch.length;
  }
  const sum = hex(await crypto.subtle.digest('SHA-256', buf));
  if (sum !== MODEL_SHA256[k]) throw new Error('モデルのファイルが壊れています（SHA-256 が一致しません）');
  await c.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } }));
  return buf.buffer;
}

export async function deleteModels() {
  if ('caches' in self) await caches.delete(CACHE);
}
