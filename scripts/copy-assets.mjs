// node_modules から、配信するファイルを public/ にコピーする（dev / build の前に自動で実行）
//  - pdf.js：CMap（日本語PDF用）・標準フォント・画像デコーダ(wasm)・ICC
//  - tesseract.js：worker・コア(wasm)・言語データ（jpn / eng、LSTM用の best_int）
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = (p) => join(root, 'node_modules', p);
const pub = (p) => join(root, 'public', p);
const copy = (from, to) => {
  if (!existsSync(from)) throw new Error('見つかりません: ' + from);
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
};

for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) copy(nm(`pdfjs-dist/${d}`), pub(`pdfjs/${d}`));

copy(nm('tesseract.js/dist/worker.min.js'), pub('tess/worker.min.js'));
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'])
  copy(nm(`tesseract.js-core/${f}`), pub(`tess/core/${f}`));
for (const l of ['jpn', 'eng']) copy(nm(`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`), pub(`tess/lang/${l}.traineddata.gz`));

console.log('copied pdf.js / tesseract.js assets to public/');
