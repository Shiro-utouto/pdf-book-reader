// テスト用の12ページのPDF（文字と目次つき）を作る。reference/make_test_pdf.py と同じ中身を、Python なしで作れるようにしたもの。
// 使い方: npm run fixtures  → tests/fixtures/book.pdf
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const N = 12;
const CHAPTERS = [1, 4, 8];
const objs = []; // objs[i] = body of object (i+1)
const add = (body) => { objs.push(body); return objs.length; };
const ref = (n) => `${n} 0 R`;
const pdfStr = (s) => '(' + s.replace(/[\\()]/g, (c) => '\\' + c) + ')';

const catalog = add(null);
const pages = add(null);
const font = add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>');
const fontB = add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>');
const pageIds = [];
for (let i = 1; i <= N; i++) {
  let cs = `BT /F2 24 Tf 72 760 Td ${pdfStr(`Page ${i} heading`)} Tj ET\n`;
  for (let j = 0; j < 20; j++) {
    cs += `BT /F1 13 Tf 72 ${720 - j * 22} Td ${pdfStr(`Line ${j + 1} of page ${i}: pharmacology kinetics receptor binding sample text.`)} Tj ET\n`;
  }
  const content = add(`<</Length ${Buffer.byteLength(cs)}>>stream\n${cs}endstream`);
  pageIds.push(add(`<</Type/Page/Parent ${ref(pages)}/MediaBox[0 0 612 792]/Resources<</Font<</F1 ${ref(font)}/F2 ${ref(fontB)}>>>>/Contents ${ref(content)}>>`));
}
const outlines = add(null);
const items = CHAPTERS.map(() => add(null));
items.forEach((id, k) => {
  const p = CHAPTERS[k];
  const prev = k > 0 ? `/Prev ${ref(items[k - 1])}` : '';
  const next = k < items.length - 1 ? `/Next ${ref(items[k + 1])}` : '';
  objs[id - 1] = `<</Title ${pdfStr(`Chapter at page ${p}`)}/Parent ${ref(outlines)}${prev}${next}/Dest[${ref(pageIds[p - 1])}/XYZ 0 792 0]>>`;
});
objs[outlines - 1] = `<</Type/Outlines/First ${ref(items[0])}/Last ${ref(items[items.length - 1])}/Count ${items.length}>>`;
objs[pages - 1] = `<</Type/Pages/Count ${N}/Kids[${pageIds.map(ref).join(' ')}]>>`;
objs[catalog - 1] = `<</Type/Catalog/Pages ${ref(pages)}/Outlines ${ref(outlines)}/PageMode/UseOutlines>>`;

let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
const offs = [];
objs.forEach((body, i) => { offs.push(Buffer.byteLength(out, 'latin1')); out += `${i + 1} 0 obj\n${body}\nendobj\n`; });
const xref = Buffer.byteLength(out, 'latin1');
out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
out += `trailer\n<</Size ${objs.length + 1}/Root ${ref(catalog)}>>\nstartxref\n${xref}\n%%EOF\n`;

const dest = fileURLToPath(new URL('./book.pdf', import.meta.url));
writeFileSync(dest, Buffer.from(out, 'latin1'));
console.log('wrote', dest);
