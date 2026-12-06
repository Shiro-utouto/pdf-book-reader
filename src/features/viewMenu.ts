import { G, S, saveG } from '../state';
import type { Theme, ViewMode } from '../types';
import { $ } from '../util';
import { hidePop, showPop, toast } from '../ui/pop';
import { saveMeta } from '../store/save';
import { buildBook, edgeLabels, insertBlank, removeBlank, setBlanks } from '../core/book';
import { zoomStep } from './zoom';

/* ---------- 表示の設定（並べ方・見開きの調整・綴じ方向・背景・アニメ・付箋・拡大） ---------- */

export function applyTheme() {
  document.body.classList.remove('r-light', 'r-sepia', 'r-night');
  document.body.classList.add('r-' + G.theme);
  document.body.classList.toggle('notes-compact', !!G.notesCompact);
}

/** 今の見開きで、読む順で最初のページの前に白紙を入れる（見開きの組み合わせが1ページずれる） */
function addBlankHere() {
  if (!S.pdf) return;
  const p = S.cur;
  insertBlank(p);
  toast(`p.${p} の前に白紙を入れました`, () => removeBlank(p));
}

export function initViewMenu() {
  $('#bView').onclick = (e) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const cur = (n: string) => String(n === 'theme' || n === 'anim' ? G[n as 'theme' | 'anim'] : S.view[n as 'mode' | 'rtl']);
    const rad = (n: string, v: string, l: string) => `<label><input type="radio" name="${n}" value="${v}" ${cur(n) === v ? 'checked' : ''}>${l}</label>`;
    const nb = (S.view.blanks || []).length;
    const po = showPop(
      r.left,
      r.bottom,
      `<h4>ページの並べ方</h4><div class="r">${rad('mode', 'auto', '自動')}${rad('mode', 'single', '1ページ')}${rad('mode', 'spread', '見開き')}</div>
  <label><input type="checkbox" id="vCover" ${S.view.cover ? 'checked' : ''}>表紙（1ページ目）を単独で表示</label>
  <h4>見開きの調整</h4><div class="r"><button class="btn" data-a="blank" ${S.pdf ? '' : 'disabled'}>＋ ここに白紙を入れる</button>${nb ? `<button class="btn" data-a="noblank">白紙をすべて取る（${nb}枚）</button>` : ''}</div>
  <p class="tag" style="margin:0 2px;max-width:300px">見開きの左右がずれている本で、今のページの前に白紙を1枚入れて組み合わせを直します。白紙は上にマウスを乗せると取れます。</p>
  <h4>綴じ方向</h4><div class="r">${rad('rtl', 'false', '左綴じ（横書きの本）')}${rad('rtl', 'true', '右綴じ（縦書き・マンガ）')}</div>
  <h4>背景</h4><div class="r">${rad('theme', 'light', '白')}${rad('theme', 'sepia', 'セピア')}${rad('theme', 'night', '夜')}</div>
  <h4>ページめくり</h4><div class="r">${rad('anim', 'true', 'アニメあり')}${rad('anim', 'false', 'なし')}</div>
  <label><input type="checkbox" id="vNotes" ${G.notesCompact ? '' : 'checked'}>付箋の中身をページに表示する</label>
  <h4>拡大</h4><div class="r"><button class="btn" data-z="-1" aria-label="縮小">−</button><b style="min-width:4em;text-align:center">${Math.round(G.zoom * 100)}%</b><button class="btn" data-z="1" aria-label="拡大">＋</button><button class="btn" data-z="0">画面に合わせる</button></div>`,
    );
    po.onclick = (e) => {
      const t = e.target as HTMLElement;
      const a = t.closest<HTMLElement>('button[data-a]')?.dataset.a;
      if (a === 'blank') {
        hidePop();
        addBlankHere();
        return;
      }
      if (a === 'noblank') {
        const old = [...(S.view.blanks || [])];
        hidePop();
        setBlanks([]);
        toast('白紙をすべて取りました', () => setBlanks(old));
        return;
      }
      const b = t.closest<HTMLElement>('button[data-z]');
      if (!b) return;
      zoomStep(+b.dataset.z! as 1 | -1 | 0);
      b.parentElement!.querySelector('b')!.textContent = Math.round(G.zoom * 100) + '%';
    };
    po.oninput = (e) => {
      const t = e.target as HTMLInputElement;
      if (t.id === 'vCover') S.view.cover = t.checked;
      else if (t.id === 'vNotes') {
        G.notesCompact = !t.checked;
        applyTheme();
      } else if (t.name === 'theme') {
        G.theme = t.value as Theme;
        applyTheme();
      } else if (t.name === 'anim') G.anim = t.value === 'true';
      else if (t.name === 'rtl') {
        S.view.rtl = t.value === 'true';
        edgeLabels();
      } else if (t.name === 'mode') S.view.mode = t.value as ViewMode;
      saveG();
      if (['vCover', 'rtl', 'mode'].includes(t.id || t.name)) {
        saveMeta();
        buildBook();
      }
    };
  };
}
