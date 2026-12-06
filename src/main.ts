import './styles/app.css';
import { S } from './state';
import { $, parseNum } from './util';
import { go, goLeft, goRight, next, prev, removeBlank, watchResize } from './core/book';
import { initZoom, zoomStep } from './features/zoom';
import { initLoupe, toggleLoupe } from './features/loupe';
import { hidePop, initPop, pop, toast } from './ui/pop';
import { initAnnotations, setRange, setTool } from './features/annotations';
import { initBookmarks, toggleBm } from './features/bookmarks';
import { applyTheme, initViewMenu } from './features/viewMenu';
import { initSide } from './features/side';
import { initToc } from './features/toc';
import { initMemo, renderMemo } from './features/memo';
import { initFind, openFind } from './features/find';
import { initPanel } from './features/panel';
import { initShelf, openBlob, renderLib } from './features/shelf';
import { initBackup } from './features/backup';
import { openGuide } from './features/guide';
import { requestPersist } from './store/save';
import { initPwa } from './pwa';
import { hydrateIcons } from './ui/icons';
import { initTips } from './ui/tip';
import { initThumbs } from './features/thumbs';

hydrateIcons();
initTips();
initThumbs();
initPop();
initAnnotations();
initBookmarks();
initViewMenu();
initSide();
initToc();
initMemo();
initFind();
initPanel();
initShelf();
initBackup();
initPwa();
initZoom();
initLoupe();
watchResize();

// 見開きの調整用の白紙を取る
$("#stage").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".bk-rm");
  if (b) removeBlank(+b.dataset.b!);
});

/* ---------- ページ送り ---------- */
$('#eL').onclick = goLeft;
$('#eR').onclick = goRight;
$('#bPrev').onclick = goLeft;
$('#bNext').onclick = goRight;
$('#fJump').onsubmit = (e) => {
  e.preventDefault();
  const inp = $<HTMLInputElement>('#pIn');
  const v = parseNum(inp.value);
  if (v) go(v, false);
  inp.blur();
};
$<HTMLInputElement>('#pIn').onfocus = (e) => (e.target as HTMLInputElement).select();
$<HTMLInputElement>('#rng').oninput = (e) => ($<HTMLInputElement>('#pIn').value = (e.target as HTMLInputElement).value);
$<HTMLInputElement>('#rng').onchange = (e) => go(+(e.target as HTMLInputElement).value, false);
$('#bSample').onclick = openGuide;

/* ---------- キーボード ---------- */
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !pop().hidden) {
    hidePop();
    return;
  }
  const tg = e.target as HTMLElement;
  // 文字を打つ欄ではキーをそのまま使う
  const typing = tg.closest?.('textarea,[contenteditable],input:not([type=range],[type=checkbox],[type=radio],[type=button])');
  if (typing) return;
  // 選択肢（select）・スライダー・チェックにフォーカスが残っていても、← → などでページをめくる
  // （以前は、選択肢の値が勝手に変わり、ページはめくれなかった）
  if (tg.closest?.('select,input') && S.pdf && ['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', 'Home', 'End'].includes(e.key)) {
    tg.blur();
  } else if (tg.closest?.('select,input')) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 'f' && S.pdf) {
    e.preventDefault();
    openFind();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (!S.pdf) return;
  if (k === 'ArrowRight') {
    e.preventDefault();
    goRight();
  } else if (k === 'ArrowLeft') {
    e.preventDefault();
    goLeft();
  } else if (k === 'PageDown' || k === ' ') {
    e.preventDefault();
    next();
  } else if (k === 'PageUp') {
    e.preventDefault();
    prev();
  } else if (k === 'Home') go(1, false);
  else if (k === 'End') go(S.N, false);
  else if (k === 'b' || k === 'B') toggleBm();
  else if (k === 'v' || k === 'V') setTool('select');
  else if (k === 'h' || k === 'H') setTool('mark');
  else if (k === 'n' || k === 'N') setTool('note');
  else if (k === 'e' || k === 'E') setTool('erase');
  else if (k === 'l' || k === 'L') toggleLoupe();
  else if (k === '+' || k === ';' || k === '=') zoomStep(1);
  else if (k === '-') zoomStep(-1);
  else if (k === '0') zoomStep(0);
  else if ((k === 'r' || k === 'R') && S.tool === 'mark') setRange(!S.rangeMode);
});

/* ---------- PDFをドロップして開く ---------- */
let dep = 0;
const hasF = (e: DragEvent) => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', (e) => {
  if (hasF(e)) {
    dep++;
    document.body.classList.add('over');
  }
});
addEventListener('dragleave', (e) => {
  if (hasF(e) && --dep <= 0) {
    dep = 0;
    document.body.classList.remove('over');
  }
});
addEventListener('dragover', (e) => {
  if (hasF(e)) e.preventDefault();
});
addEventListener('drop', (e) => {
  if (!hasF(e)) return;
  e.preventDefault();
  dep = 0;
  document.body.classList.remove('over');
  const f = [...(e.dataTransfer?.files || [])].find((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
  if (f) openBlob(f, f.name);
  else toast('PDFファイルをドロップしてください');
});

applyTheme();
setTool('select');
renderLib();
renderMemo();
requestPersist();

// テストから中の状態を見られるようにする（開発中のみ）。scripts/ocr-bench.mjs もこれを使う
if (import.meta.env.DEV) {
  (window as unknown as { __S: typeof S }).__S = S;
  import('./features/ocr').then((m) => ((window as unknown as { __ocr: typeof m }).__ocr = m));
}
