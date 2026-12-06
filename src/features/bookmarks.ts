import { S } from '../state';
import type { Bookmark } from '../types';
import { $, BMC, debounce, esc } from '../util';
import { dots, hidePop, showPop, toast } from '../ui/pop';
import { saveMeta } from '../store/save';
import { refresh } from './annotations';
import { renderMemo } from './memo';
import { renderToc } from './toc';

/* ---------- しおり ---------- */

export const getBm = (p: number) => (S.meta.bookmarks || []).find((b) => b.p === p);

export function bmState() {
  const b = (S.meta.bookmarks || []).find((b) => S.curSpread.includes(b.p));
  $('#bBm').setAttribute('aria-pressed', String(!!b));
  $('#bBm').style.setProperty('--bc', b?.c || BMC[0]);
}

function bmChanged(p: number) {
  refresh(p);
  bmState();
  saveMeta();
  renderMemo();
  if (!$('#p-toc').hidden) renderToc();
}

export function toggleBm() {
  if (!S.pdf) return;
  const r = $('#bBm').getBoundingClientRect();
  const ex = (S.meta.bookmarks || []).find((b) => S.curSpread.includes(b.p));
  if (ex) {
    bmPop(ex, r.left + r.width / 2, r.bottom);
    return;
  }
  const b: Bookmark = { p: S.cur, t: Date.now(), c: BMC[0], n: '' };
  S.meta.bookmarks.push(b);
  bmChanged(b.p);
  bmPop(b, r.left + r.width / 2, r.bottom);
}

export function bmPop(b: Bookmark, x: number, y: number) {
  const po = showPop(
    x,
    y,
    `<h4>しおり p.${b.p}</h4><input class="tin" id="bmN" placeholder="名前やメモ（例：第3章のまとめ）" value="${esc(b.n)}" aria-label="しおりの名前"><div class="r">${dots(b.c, BMC, 'しおりの色')}<span style="flex:1"></span><button class="btn" data-a="del">外す</button><button class="btn pri" data-a="ok">閉じる</button></div>`,
  );
  const inp = $<HTMLInputElement>('#bmN');
  setTimeout(() => {
    inp.focus();
    inp.select();
  }, 0);
  inp.onkeydown = (e) => {
    if (e.key === 'Enter') hidePop();
  };
  po.oninput = () => {
    b.n = inp.value;
    saveMeta();
    debounce('memo', 400, () => {
      renderMemo();
      refresh(b.p);
    });
  };
  po.onclick = (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    if (t.dataset.c) {
      b.c = t.dataset.c;
      bmChanged(b.p);
    } else if (t.dataset.a === 'del') {
      const i = S.meta.bookmarks.indexOf(b);
      S.meta.bookmarks.splice(i, 1);
      hidePop();
      bmChanged(b.p);
      toast('しおりを外しました', () => {
        S.meta.bookmarks.splice(i, 0, b);
        bmChanged(b.p);
      });
    } else if (t.dataset.a === 'ok') hidePop();
  };
}

export function initBookmarks() {
  $('#bBm').onclick = toggleBm;
}
