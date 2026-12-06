import { G, S, saveG } from '../state';
import { $ } from '../util';
import { hasText, pdfText, textOf } from '../core/pdf';
import { copy } from '../ui/pop';
import { saveMeta } from '../store/save';
import { translate, type Lang } from './translate';
import { engine, localOcr, type OcrEngine } from './ocr';
import { ensureNdl, ndlReady, ndlSizeMB } from '../ocr/ndl/client';

/* ---------- 右の文字パネル（ページの文字を表示・コピー・文字認識） ---------- */

let panelP: number | null = null;
let ocrBusy = false;
let batchRun = 0;

const ocrSt = (t: string) => ($('#ocrSt').textContent = t);
const isOpen = () => $('#app').classList.contains('po');

export async function renderPanel() {
  if (!S.pdf) {
    $('#txtBox').textContent = '';
    $('#pChips').innerHTML = '';
    return;
  }
  if (panelP === null || !S.curSpread.includes(panelP)) panelP = S.cur;
  renderEngine();
  const p = panelP;
  $('#pChips').innerHTML = S.curSpread.map((x) => `<button data-p="${x}" aria-pressed="${x === p}">p.${x}</button>`).join('');
  const s = await pdfText(p);
  if (p !== panelP) return;
  const o = S.ann[p]?.ocr || '';
  $('#txtLabel').textContent = !s && o ? `p.${p} の文字（文字認識の結果）` : `p.${p} の文字`;
  $('#txtBox').textContent = s || o;
  $('#bOcrL').hidden = !!s;
  $('#bOcrL').textContent = o ? '文字認識をやり直す（無料）' : '文字認識（無料・端末内）';
}

/** 認識のしかたの説明（高精度モデルが端末にあるか） */
async function renderEngine() {
  const e = engine();
  $<HTMLSelectElement>('#ocrEng').value = e;
  const note = $('#ocrNote');
  const prep = $('#bNdlPrep');
  if (e === 'auto') {
    note.textContent = '最初に読むページで、英語の本か日本語の本かを見分けて、その本に合う読み方を覚えます。';
    prep.hidden = true;
    return;
  }
  if (e === 'en' || e === 'tess') {
    note.textContent =
      e === 'en'
        ? '英語の本向け（tesseract・英語の辞書）。英単語の綴りに強く、1ページ数秒で読めます。オフラインで使えます。'
        : '日本語と英語が混ざった資料向け（tesseract）。オフラインで使えます。';
    prep.hidden = true;
    return;
  }
  const ok = await ndlReady();
  note.textContent = ok
    ? '高精度モデル：この端末に保存済み（オフラインで使えます）。国立国会図書館の NDLOCR-Lite（CC BY 4.0）を使っています。'
    : `国立国会図書館の NDLOCR-Lite（CC BY 4.0）で読み取ります。初回だけモデル（約${ndlSizeMB()}MB）をダウンロードし、以後はオフラインで使えます。Wi-Fi のときにどうぞ。`;
  prep.hidden = ok;
}

/** 失敗したときの説明（高精度モデルの初回ダウンロードに失敗したときは、ネットのことを伝える） */
async function failMsg(e: unknown) {
  if (engine() === 'ndl' && !(await ndlReady()))
    return '高精度モデルをダウンロードできませんでした。ネットにつながっているか確かめて、もう一度お試しください（「標準」に切り替えるとすぐ使えます）。';
  return `文字認識に失敗しました（${(e as Error)?.message || e}）。再読み込みしてもう一度お試しください。`;
}

function ocrLock(on: boolean) {
  ocrBusy = on;
  ($('#bOcrL') as HTMLButtonElement).disabled = on;
  $('#bOcrAll').textContent = on && batchRun ? 'まとめて文字認識を止める' : '文字のないページをまとめて文字認識';
}

/** 表示中のページを文字認識する */
async function ocrOne() {
  if (!S.pdf || ocrBusy || panelP === null) return;
  const p = panelP;
  ocrLock(true);
  ocrSt('準備中…');
  try {
    const n = await localOcr(p, ocrSt);
    ocrSt(n ? `p.${p} を読み取りました。文字を選んでコピー・マーカー・検索ができます。` : `p.${p} から文字を見つけられませんでした。`);
  } catch (e) {
    console.error(e);
    ocrSt(await failMsg(e));
  } finally {
    ocrLock(false);
    if (panelP === p) renderPanel();
    renderEngine();
  }
}

/** 文字のないページをまとめて認識する（もう一度押すと止める） */
async function ocrAll() {
  if (!S.pdf) return;
  if (batchRun) {
    batchRun = 0;
    ocrSt('止めています…');
    return;
  }
  if (ocrBusy) return;
  const run = (batchRun = Date.now());
  ocrLock(true);
  const todo: number[] = [];
  for (let p = 1; p <= S.N && batchRun === run; p++) {
    if (p % 25 === 1) ocrSt(`文字のないページを探しています… ${p}/${S.N}`);
    const tc = await textOf(p);
    if (!hasText(tc) && !S.ann[p]?.w?.length) todo.push(p);
  }
  let done = 0;
  if (!todo.length) ocrSt('文字のないページはありません（または読み取り済みです）。');
  try {
    for (const p of todo) {
      if (batchRun !== run) break;
      const pre = `${done + 1}/${todo.length}ページ目（p.${p}）`;
      await localOcr(p, (m) => ocrSt(pre + m));
      done++;
    }
    if (todo.length) ocrSt(batchRun === run ? `${done}ページを読み取りました。` : `${done}ページ読み取ったところで止めました。`);
  } catch (e) {
    console.error(e);
    ocrSt(await failMsg(e));
  } finally {
    batchRun = 0;
    ocrLock(false);
    renderPanel();
  }
}

export function initPanel() {
  $('#bText').onclick = () => {
    if ($('#app').classList.toggle('po')) renderPanel();
  };
  $('#bPanelX').onclick = () => $('#app').classList.remove('po');
  $('#pChips').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (b) {
      panelP = +b.dataset.p!;
      renderPanel();
    }
  };
  $('#bCopyTxt').onclick = () => {
    const t = $('#txtBox').textContent;
    if (t) copy(t);
  };
  $('#bOcrL').onclick = ocrOne;
  // ページを訳す（文字がなければ先に文字認識する）
  $('#bTrPage').onclick = async () => {
    let t = $('#txtBox').textContent?.trim() || '';
    if (!t && panelP !== null && !ocrBusy) {
      await ocrOne();
      t = $('#txtBox').textContent?.trim() || '';
    }
    if (!t) return;
    const to = $<HTMLSelectElement>('#trTo').value;
    $('#trBox').textContent = '翻訳しています…';
    $('#trVia').textContent = '';
    try {
      const r = await translate(t, to === 'auto' ? undefined : (to as Lang));
      $('#trBox').textContent = r.text;
      $('#trVia').textContent = r.via;
    } catch {
      $('#trBox').textContent = '';
      $('#trVia').textContent = '翻訳できませんでした（ネットにつながっていないかもしれません）。';
    }
  };
  $('#bCopyTr').onclick = () => {
    const t = $('#trBox').textContent;
    if (t) copy(t);
  };
  $<HTMLSelectElement>('#ocrEng').onchange = (e) => {
    const v = (e.target as HTMLSelectElement).value as OcrEngine | 'auto';
    // 選んだものはこの本に覚える（自動に戻したら、次に読むページでもう一度見分ける）
    G.ocrEngine = v === 'auto' ? undefined : v;
    S.view.ocr = v === 'auto' ? undefined : v;
    saveMeta();
    saveG();
    renderEngine();
  };
  $('#bNdlPrep').onclick = async () => {
    if (ocrBusy) return;
    ocrLock(true);
    try {
      await ensureNdl(ocrSt);
      ocrSt('高精度モデルの準備ができました。');
    } catch (e) {
      console.error(e);
      ocrSt('モデルをダウンロードできませんでした。ネットにつながっているか確かめて、もう一度お試しください。');
    } finally {
      ocrLock(false);
      renderEngine();
    }
  };
  renderEngine();
  $('#bOcrAll').onclick = ocrAll;
}

export const panelOpen = isOpen;
