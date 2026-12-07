import { toBlobSync } from '../util';
import { openBlob } from './shelf';
import { idb } from '../store/db';
import type { ShelfBook } from '../types';

/* ---------- 使い方ブック（画像だけのPDFをその場で作る。文字認識のお試し用） ---------- */

type JpegPage = { jpg: Uint8Array; w: number; h: number };

/** JPEG画像だけのPDFを作る */
export function jpegPdf(pages: JpegPage[]) {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offs: number[] = [];
  let len = 0;
  const push = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    len += b.length;
  };
  const n = pages.length;
  const obj = (i: number) => (offs[i] = len);
  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  obj(1);
  push('1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n');
  obj(2);
  push(`2 0 obj<</Type/Pages/Count ${n}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>endobj\n`);
  pages.forEach((pg, i) => {
    const o = 3 + i * 3;
    const W = 595;
    const H = 842;
    const cs = `q ${W} 0 0 ${H} 0 0 cm /Im Do Q`;
    obj(o);
    push(`${o} 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</XObject<</Im ${o + 1} 0 R>>>>/Contents ${o + 2} 0 R>>endobj\n`);
    obj(o + 1);
    push(`${o + 1} 0 obj<</Type/XObject/Subtype/Image/Width ${pg.w}/Height ${pg.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${pg.jpg.length}>>stream\n`);
    push(pg.jpg);
    push('\nendstream endobj\n');
    obj(o + 2);
    push(`${o + 2} 0 obj<</Length ${cs.length}>>stream\n${cs}\nendstream endobj\n`);
  });
  const total = 3 + n * 3;
  const x = len;
  let xr = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) xr += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  push(xr + `trailer<</Size ${total}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

const GUIDE: [string, string, string[]][] = [
  ['PDFブックリーダー', '使い方ブック', ['このページは画像だけでできたPDFです。', '文字認識・範囲マーカーを試せます。']],
  ['1. ページをめくる', '', ['・← → キー、スペースキーでめくれます', '・画面の左右の端をクリックしても OK', '・スマホやタブレットは横にスワイプ', '・下のスライダーで好きな位置へ', '・下の数字欄にページ番号を入れて Enter でジャンプ', '・Home / End で最初と最後へ']],
  [
    '2. マーカーと付箋',
    '',
    ['・上の「マーカー」を選んで文字をなぞると線が引けます', '・文字のないページや図は、ドラッグで四角く囲めます', '  （文字のあるページでは Shift か「範囲」ボタン）', '・「付箋」を選んでページをクリックするとメモが貼れます', '・色は上の丸いボタンで選べます', '・引いた線をクリックすると色変え・コピー・削除', '・「消しゴム」でなぞると、線や付箋をまとめて消せます', '・付箋はドラッグで動かせます。書いた中身はページに出ます'],
  ],
  ['3. しおりと目次', '', ['・上のしおりボタン（B キー）で挟み、名前と色を付けられます', '・「目次」で章へ移動。見出しを足したり直したりも', '・「メモ」にしおり・マーカー・付箋が全部並びます', '・一覧から押すと、そのページへ飛びます', '・「メモを書き出す」で復習ノートにできます']],
  ['4. コピー・検索・文字認識', '', ['・文字を選ぶとマーカー・コピーのメニューが出ます', '・Ctrl + F で本の中を検索できます', '・右上の「文字・翻訳」で、ページの文字を丸ごと表示', '・画像だけのページは「文字認識」で読み取れます', '・認識した文字はコピーも検索もできるようになります', '・文字認識は端末の中で動き、ネットがなくても使えます']],
  ['5. 見開きと保存', '', ['・右上の見開きボタンで 1ページ／見開き を切り替え', '・縦書きの本やマンガは「右綴じ」にすると正しい順に', '・表紙を単独にするかどうか、白紙を入れて左右を直すこともできます', '・下の ＋ − や Ctrl＋ホイール、2本指で拡大。虫眼鏡（L キー）も', '・書き込みは自動保存。次に開くと続きから読めます', '・本棚の「バックアップ」で別の端末に書き込みを移せます', '・同じPDFを開けば、その端末でも続きから読めます']],
];

/** 文を、幅 maxW に収まるように折り返す（日本語なので1文字ずつ。句読点・閉じかっこは行頭に来ないようにする） */
export function wrap(x: { measureText(s: string): { width: number } }, text: string, maxW: number) {
  const out: string[] = [];
  let cur = '';
  for (const ch of Array.from(text)) {
    if (cur && x.measureText(cur + ch).width > maxW && !/^[、。，．）」』】！？ー]$/.test(ch)) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
const wrapAll = (x: { measureText(s: string): { width: number } }, lines: string[], maxW: number) => lines.flatMap((l) => wrap(x, l, maxW));

export async function openGuide() {
  const W = 1190;
  const H = 1684;
  const pages: JpegPage[] = [];
  await document.fonts.ready.catch(() => {});
  for (let i = 0; i < GUIDE.length; i++) {
    const [t, sub, lines] = GUIDE[i];
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d')!;
    const sans = '"Noto Sans JP","Hiragino Sans","Yu Gothic",sans-serif';
    const serif = '"Shippori Mincho","Hiragino Mincho ProN","Yu Mincho",serif';
    x.fillStyle = i ? '#fffdf8' : '#2f4a3d';
    x.fillRect(0, 0, W, H);
    if (!i) {
      x.fillStyle = '#f6f5f0';
      x.font = `600 92px ${serif}`;
      x.fillText(t, 110, 560);
      x.font = `500 54px ${sans}`;
      x.fillText(sub, 114, 660);
      x.fillStyle = '#d23a2a';
      x.fillRect(W - 230, 0, 70, 300);
      x.font = `400 34px ${sans}`;
      x.fillStyle = '#d5dcd6';
      wrapAll(x, lines, W - 228).forEach((l, j) => x.fillText(l, 114, 1300 + j * 56));
    } else {
      x.fillStyle = '#d23a2a';
      x.fillRect(110, 150, 90, 12);
      x.fillStyle = '#1c1c1a';
      x.font = `600 64px ${serif}`;
      x.fillText(t, 110, 260);
      x.font = `400 38px ${sans}`;
      // 長い行は紙の幅（左右の余白 110px を除く）で折り返す。続きの行は「・」の分だけ下げる
      let y = 400;
      for (const l of lines) {
        const parts = wrap(x, l, W - 220);
        parts.forEach((part, k) => {
          x.fillText(part, k && /^[・ 　]/.test(l) ? 110 + x.measureText('・').width : 110, y);
          y += k < parts.length - 1 ? 56 : 86;
        });
      }
      x.fillStyle = '#8a8a80';
      x.font = `400 28px ${sans}`;
      x.fillText(String(i + 1), W / 2 - 8, H - 90);
    }
    const b = toBlobSync(c, 0.85);
    pages.push({ jpg: new Uint8Array(await b.arrayBuffer()), w: W, h: H });
  }
  // 前に作った使い方ブック（中身が古いもの）は本棚から外す
  for (const b of (await idb.all<ShelfBook>('books')) || []) if (b.name === '使い方ブック') await idb.del('books', b.fp);
  openBlob(jpegPdf(pages), '使い方ブック');
}
