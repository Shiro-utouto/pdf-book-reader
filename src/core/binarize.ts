/* スマホで撮ったスキャン向けの前処理（画面に依存しない。単体テストあり）
   ページ全体を1つのしきい値で白黒にすると、影や色付きの表の見出しで文字が潰れる。
   周りの明るさに合わせてしきい値を変える Sauvola 法で白黒にする。 */

/** RGBA → グレー（0〜255） */
export function toGray(data: Uint8ClampedArray | Uint8Array, w: number, h: number) {
  const g = new Float64Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
  return g;
}

/**
 * Sauvola 法で白黒にする。win = 見る範囲（px、奇数）、k = 感度、R = 標準偏差の最大
 * 戻り値は RGBA（文字が黒 0、背景が白 255）
 */
export function sauvola(data: Uint8ClampedArray | Uint8Array, w: number, h: number, win = 41, k = 0.25, R = 128) {
  const g = toGray(data, w, h);
  // 積分画像（和と二乗和）
  const W1 = w + 1;
  const S = new Float64Array(W1 * (h + 1));
  const Q = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) {
    let rs = 0;
    let rq = 0;
    for (let x = 0; x < w; x++) {
      const v = g[y * w + x];
      rs += v;
      rq += v * v;
      S[(y + 1) * W1 + x + 1] = S[y * W1 + x + 1] + rs;
      Q[(y + 1) * W1 + x + 1] = Q[y * W1 + x + 1] + rq;
    }
  }
  const r = win >> 1;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const n = (x1 - x0) * (y1 - y0);
      const s = S[y1 * W1 + x1] - S[y0 * W1 + x1] - S[y1 * W1 + x0] + S[y0 * W1 + x0];
      const q = Q[y1 * W1 + x1] - Q[y0 * W1 + x1] - Q[y1 * W1 + x0] + Q[y0 * W1 + x0];
      const m = s / n;
      const sd = Math.sqrt(Math.max(0, q / n - m * m));
      const t = m * (1 + k * (sd / R - 1));
      const v = g[y * w + x] > t ? 255 : 0;
      const o = (y * w + x) * 4;
      out[o] = out[o + 1] = out[o + 2] = v;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** OCR の単語がゴミ（端の影・リング・ノイズ）っぽいか */
export function isJunk(text: string, conf: number) {
  const t = text.trim();
  if (!t) return true;
  const letters = (t.match(/[A-Za-z0-9぀-ヿ㐀-鿿]/g) || []).length;
  if (letters === 0) return conf < 80; // 記号だけ
  if (t.length <= 2 && conf < 60) return true; // 短くて自信がない
  return conf < 25;
}
