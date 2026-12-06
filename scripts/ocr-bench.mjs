// 文字認識の精度を測る（開発用）。npm run dev を起動した状態で:
//   node scripts/ocr-bench.mjs
// - 正解が分かっている「スキャン風」のページ（日本語の横書き・縦書き・英語・混在、解像度違い）を作って読ませる
// - tests/fixtures/ocr/ の画像（国立国会図書館のスキャンなど）は、本家 NDLOCR-Lite（Python）の出力と比べる
// 文字誤り率（CER）= 編集距離 / 正解の文字数。空白は無視、NFKC でそろえてから比べる。小さいほど良い。
import { chromium } from '@playwright/test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fx = join(root, 'tests', 'fixtures');
const URL_ = process.env.BENCH_URL || 'http://localhost:5173/';

const JA = [
  '薬物動態学は、薬が体の中でどのように吸収され、分布し、代謝され、排泄されるかを扱う学問である。',
  '経口投与された薬物は、消化管から吸収されたのち門脈を経て肝臓に運ばれ、一部は初回通過効果によって代謝される。',
  '血漿タンパク質と結合していない遊離形の薬物だけが、組織へ移行して薬理作用を示すことができる。',
  '腎排泄は糸球体ろ過、尿細管分泌、尿細管再吸収の三つの過程の組み合わせで決まる。',
  '半減期は消失速度定数に反比例し、分布容積が大きい薬物ほど長くなる傾向がある。',
  'シトクロムＰ４５０の誘導や阻害によって、併用薬の血中濃度が大きく変わることがある。',
];
const MIX = [
  'ミカエリス・メンテン式 v = Vmax[S]/(Km+[S]) において、Km は最大速度の半分を与える基質濃度である。',
  'アセトアミノフェン（acetaminophen）は CYP2E1 により NAPQI に代謝され、グルタチオンで解毒される。',
  '生物学的利用率 F = AUC(po)/AUC(iv) × 100 (%) として求める。',
  'β遮断薬（β-blocker）は心拍数を下げ、ACE阻害薬は血圧を下げる。',
];
const EN = [
  'Pharmacokinetics describes how the body affects a drug through absorption, distribution,',
  'metabolism and excretion. The volume of distribution relates the amount of drug in the',
  'body to the concentration measured in plasma. Clearance is the volume of plasma from',
  'which the drug is completely removed per unit of time, and it determines the steady state.',
];

const cases = [
  { name: '合成・日本語横書き 200dpi', kind: 'yoko', lines: JA, dpi: 200 },
  { name: '合成・日本語横書き 150dpi', kind: 'yoko', lines: JA, dpi: 150 },
  { name: '合成・日本語横書き 110dpi（粗いコピー）', kind: 'yoko', lines: JA, dpi: 110, noise: 28 },
  { name: '合成・日英混在 150dpi', kind: 'yoko', lines: MIX, dpi: 150 },
  { name: '合成・英語 150dpi', kind: 'yoko', lines: EN, dpi: 150, font: 'Times New Roman' },
  { name: '合成・日本語縦書き 150dpi', kind: 'tate', lines: JA.slice(0, 5), dpi: 150 },
];

for (const f of readdirSync(join(fx, 'ocr')).filter((f) => /\.(png|jpe?g)$/i.test(f))) {
  const txt = join(fx, 'ocr', f.replace(/\.(png|jpe?g)$/i, '.txt'));
  if (existsSync(txt)) cases.push({ name: 'NDL見本・' + f.replace(/\.(png|jpe?g)$/i, ''), file: join(fx, 'ocr', f), ref: readFileSync(txt, 'utf8') });
}

const norm = (s) => s.normalize('NFKC').replace(/\s+/g, '');
function lev(a, b) {
  a = Array.from(a);
  b = Array.from(b);
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const cer = (ref, hyp) => lev(norm(ref), norm(hyp)) / Math.max(1, Array.from(norm(ref)).length);
/** 並び順を無視した文字の一致（F値）。表など読み順の違いを除いて比べる用 */
function bagF(ref, hyp) {
  const cnt = (s) => { const m = new Map(); for (const c of Array.from(norm(s))) m.set(c, (m.get(c) || 0) + 1); return m; };
  const a = cnt(ref), b = cnt(hyp);
  let tp = 0; for (const [c, n] of a) tp += Math.min(n, b.get(c) || 0);
  const R = tp / Math.max(1, Array.from(norm(ref)).length), P = tp / Math.max(1, Array.from(norm(hyp)).length);
  return P + R ? (2 * P * R) / (P + R) : 0;
}

const engines = (process.env.ENGINES || 'tess,ndl').split(',');

const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
const page = await browser.newPage();
// 高精度モデルは手元のコピー（tests/fixtures/ndl-models）を使う
await page.route('https://raw.githubusercontent.com/ndl-lab/ndlocr-lite/**', (r) => {
  const f = join(fx, 'ndl-models', r.request().url().split('/').pop());
  return existsSync(f) ? r.fulfill({ path: f, contentType: 'application/octet-stream' }) : r.continue();
});
page.on('console', (m) => m.type() === 'error' && console.log('  [page]', m.text()));
await page.goto(URL_);
await page.waitForFunction(() => window.__ocr);

const rows = [];
for (const c of cases) {
  const src = c.file ? 'data:image/' + (c.file.endsWith('png') ? 'png' : 'jpeg') + ';base64,' + readFileSync(c.file).toString('base64') : null;
  const ref = c.ref ?? (c.kind === 'tate' ? c.lines.join('') : c.lines.join('\n'));
  const row = { name: c.name };
  for (const eng of engines) {
    const t0 = Date.now();
    const out = await page.evaluate(
      async ({ c, src, eng }) => {
        const O = window.__ocr;
        let canvas;
        if (src) {
          const img = new Image();
          img.src = src;
          await img.decode();
          canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          canvas.getContext('2d').drawImage(img, 0, 0);
        } else {
          // A4 の紙に、10.5pt の文字を「スキャン」したような画像を作る
          const dpi = c.dpi;
          const W = Math.round(8.27 * dpi);
          const H = Math.round(11.69 * dpi);
          const hi = 3; // 高解像度で描いてから縮める
          const big = document.createElement('canvas');
          big.width = W * hi;
          big.height = H * hi;
          const x = big.getContext('2d');
          x.fillStyle = '#f4f1ea';
          x.fillRect(0, 0, big.width, big.height);
          x.translate(big.width / 2, big.height / 2);
          x.rotate((0.45 * Math.PI) / 180);
          x.translate(-big.width / 2, -big.height / 2);
          x.fillStyle = '#222';
          const pt = (10.5 / 72) * dpi * hi;
          x.font = `${pt}px "${c.font || 'Yu Mincho'}", serif`;
          const m = 0.9 * dpi * hi;
          if (c.kind === 'tate') {
            let col = big.width - m;
            for (const line of c.lines) {
              let y = m;
              for (const ch of Array.from(line)) {
                if (y > big.height - m) {
                  col -= pt * 1.8;
                  y = m;
                }
                const rot = /[ー－―…‥（）「」]/.test(ch);
                x.save();
                x.translate(col, y + pt * 0.5);
                if (rot) x.rotate(Math.PI / 2);
                x.textAlign = 'center';
                x.textBaseline = 'middle';
                x.fillText(ch, 0, 0);
                x.restore();
                y += pt * 1.05;
              }
              col -= pt * 1.8;
            }
          } else {
            let y = m + pt;
            const maxW = big.width - 2 * m;
            for (const line of c.lines) {
              // 行の折り返し
              let cur = '';
              for (const ch of Array.from(line)) {
                if (x.measureText(cur + ch).width > maxW) {
                  x.fillText(cur, m, y);
                  y += pt * 1.75;
                  cur = '';
                }
                cur += ch;
              }
              x.fillText(cur, m, y);
              y += pt * 1.75 * 1.4;
            }
          }
          canvas = document.createElement('canvas');
          canvas.width = W;
          canvas.height = H;
          const y2 = canvas.getContext('2d', { willReadFrequently: true });
          y2.imageSmoothingQuality = 'high';
          y2.filter = 'blur(0.35px)';
          y2.drawImage(big, 0, 0, W, H);
          y2.filter = 'none';
          const d = y2.getImageData(0, 0, W, H);
          const amp = c.noise ?? 16;
          let s = 1;
          for (let i = 0; i < d.data.length; i += 4) {
            s = (s * 16807) % 2147483647;
            const n = ((s / 2147483647) - 0.5) * amp;
            d.data[i] += n;
            d.data[i + 1] += n;
            d.data[i + 2] += n;
          }
          y2.putImageData(d, 0, 0);
        }
        const scaleTo = (cv, long) => {
          const k = long / Math.max(cv.width, cv.height);
          const o = document.createElement('canvas');
          o.width = Math.round(cv.width * k);
          o.height = Math.round(cv.height * k);
          const g = o.getContext('2d', { willReadFrequently: true });
          g.imageSmoothingQuality = 'high';
          g.drawImage(cv, 0, 0, o.width, o.height);
          return o;
        };
        if (eng === 'ndl') return (await O.ndlCanvas(scaleTo(canvas, Math.min(2000, Math.max(canvas.width, canvas.height))))).text;
        const w = await O.getTess();
        if (eng === 'tess-3000') {
          // 比べる用：長い辺 3000px に拡大
          const r = await O.tessCanvas(scaleTo(canvas, 3000), { longSide: 3000, minConf: 25 });
          return r.text;
        }
        return (await O.tessCanvas(scaleTo(canvas, O.TESS.longSide))).text;
      },
      { c, src, eng },
    );
    row[eng] = cer(ref, out);
    row[eng + ' F'] = bagF(ref, out);
    row[eng + ' 秒'] = (Date.now() - t0) / 1000;
    if (process.env.SHOW) console.log(`--- ${c.name} / ${eng}\n${out}\n`);
  }
  rows.push(row);
  console.log(c.name, engines.map((e) => `${e}: CER ${(row[e] * 100).toFixed(1)}% 文字F ${row[e + ' F'].toFixed(3)} (${row[e + ' 秒'].toFixed(1)}s)`).join(' | '));
}
const avg = (e, f = () => true) => {
  const xs = rows.filter(f).map((r) => r[e]);
  return ((xs.reduce((a, b) => a + b, 0) / xs.length) * 100).toFixed(1) + '%';
};
console.log('\n平均 CER（合成・正解あり）:', engines.map((e) => `${e} ${avg(e, (r) => r.name.startsWith('合成'))}`).join(' | '));
console.log('平均 CER（NDL見本・本家出力と比較）:', engines.map((e) => `${e} ${avg(e, (r) => r.name.startsWith('NDL'))}`).join(' | '));
await browser.close();
