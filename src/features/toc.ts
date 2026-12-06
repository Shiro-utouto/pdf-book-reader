import { S, lastOf } from '../state';
import type { TocItem } from '../types';
import { $, esc, parseNum, uidGen } from '../util';
import { destPage, pageText } from '../core/pdf';
import { go } from '../core/book';
import { toast } from '../ui/pop';
import { icon } from '../ui/icons';
import { saveMeta } from '../store/save';
import { closeSideNarrow } from './side';

/* ---------- 目次（PDFの目次を表示・自分で編集） ---------- */

type OutlineItem = { t: string; dest: unknown; lv: number };
let pdfOutline: OutlineItem[] | null = null;
let tocEdit = false;

const IC: Record<string, string> = {
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  dn: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  out: '<path d="M15 5l-7 7 7 7"/>',
  in: '<path d="M9 5l7 7-7 7"/>',
  del: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const ICN: Record<string, string> = { up: 'chevron-up', dn: 'chevron-down', out: 'chevron-left', in: 'chevron-right', del: 'trash' };
const icn = (k: string) => (ICN[k] ? icon(ICN[k]) : `<svg class="i" viewBox="0 0 24 24">${IC[k]}</svg>`);

export async function buildToc() {
  pdfOutline = null;
  tocEdit = false;
  try {
    const ol = await S.pdf!.getOutline();
    if (ol?.length) {
      const out: OutlineItem[] = [];
      const walk = (xs: typeof ol, lv: number) =>
        xs.forEach((x) => {
          out.push({ t: x.title, dest: x.dest, lv });
          if (x.items?.length) walk(x.items, Math.min(lv + 1, 3));
        });
      walk(ol, 0);
      pdfOutline = out;
    }
  } catch {
    /* 目次なし */
  }
  renderToc();
}

/** 編集を始めるとき、PDFの目次を自分の目次に写す */
async function tocToUser() {
  if (S.meta.toc) return;
  const toc: TocItem[] = [];
  for (const o of pdfOutline || []) toc.push({ id: uidGen(), t: o.t, p: (await destPage(o.dest)) || 1, lv: o.lv });
  S.meta.toc = toc;
}

export function renderToc() {
  const el = $('#p-toc');
  if (!S.pdf) {
    el.innerHTML = '';
    return;
  }
  const toc = S.meta.toc;
  const list: (TocItem | OutlineItem)[] | null = toc || pdfOutline;
  // 今読んでいる章
  let ci = -1;
  let cp = 0;
  if (toc)
    toc.forEach((t, i) => {
      if (t.p <= lastOf() && t.p >= cp) {
        cp = t.p;
        ci = i;
      }
    });
  let h = `<div class="acts"><button class="btn" data-a="add">＋ このページを目次に追加</button>${tocEdit ? '<button class="btn pri" data-a="done">完了</button>' : list?.length ? '<button class="btn" data-a="edit">編集</button>' : ''}</div>`;
  if (!list?.length) h += '<p class="emp">このPDFには目次がありません。「＋ このページを目次に追加」で自分の目次を作れます。</p>';
  else if (tocEdit && toc)
    h +=
      toc
        .map(
          (t, i) =>
            `<div class="te" data-i="${i}" style="margin-left:${(t.lv || 0) * 14}px"><input class="tt" value="${esc(t.t)}" aria-label="見出し"><input class="tp" inputmode="numeric" value="${t.p}" aria-label="ページ"><button data-a="out" title="階層を上げる" aria-label="階層を上げる">${icn('out')}</button><button data-a="in" title="階層を下げる" aria-label="階層を下げる">${icn('in')}</button><button data-a="up" title="上へ" aria-label="上へ">${icn('up')}</button><button data-a="dn" title="下へ" aria-label="下へ">${icn('dn')}</button><button data-a="del" title="削除" aria-label="削除">${icn('del')}</button></div>`,
        )
        .join('') +
      (pdfOutline ? '<button class="btn" data-a="reset" style="margin-top:12px">PDFの元の目次に戻す</button>' : '') +
      '<p class="tag" style="margin-top:10px">見出しとページ番号はその場で書き換えられます。‹ › で階層、↑↓ で順番を変えます。</p>';
  else
    h += list
      .map(
        (t, i) =>
          `<button class="li${i === ci ? ' cur' : ''}" data-i="${i}" style="padding-left:${10 + (t.lv || 0) * 16}px">${toc ? `<span class="pn">p.${(t as TocItem).p}</span>` : ''}${esc(t.t)}</button>`,
      )
      .join('');
  el.innerHTML = h;
}

export function initToc() {
  $('#p-toc').addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b || !S.pdf) return;
    const a = b.dataset.a;
    if (a === 'edit') {
      await tocToUser();
      tocEdit = true;
      saveMeta();
      renderToc();
      return;
    }
    if (a === 'done') {
      tocEdit = false;
      renderToc();
      return;
    }
    if (a === 'reset') {
      const old = S.meta.toc;
      S.meta.toc = null;
      tocEdit = false;
      saveMeta();
      renderToc();
      toast('PDFの元の目次に戻しました', () => {
        S.meta.toc = old;
        saveMeta();
        renderToc();
      });
      return;
    }
    if (a === 'add') {
      await tocToUser();
      const toc = S.meta.toc!;
      const p = S.curSpread.length > 1 && !S.view.rtl ? S.curSpread[0] : S.cur;
      let t =
        (await pageText(p))
          .split('\n')
          .map((x) => x.trim())
          .find((x) => x.length > 1) || '';
      t = t.slice(0, 40) || `p.${p}`;
      let i = toc.findIndex((x) => x.p > p);
      if (i < 0) i = toc.length;
      const lv = i > 0 ? toc[i - 1].lv || 0 : 0;
      toc.splice(i, 0, { id: uidGen(), t, p, lv });
      tocEdit = true;
      saveMeta();
      renderToc();
      const inp = $<HTMLInputElement>(`#p-toc .te[data-i="${i}"] .tt`);
      inp?.focus();
      inp?.select();
      return;
    }
    const row = b.closest<HTMLElement>('.te');
    if (row) {
      const i = +row.dataset.i!;
      const T = S.meta.toc!;
      const t = T[i];
      if (a === 'out') t.lv = Math.max(0, (t.lv || 0) - 1);
      else if (a === 'in') t.lv = Math.min(3, (t.lv || 0) + 1);
      else if (a === 'up' && i > 0) [T[i - 1], T[i]] = [T[i], T[i - 1]];
      else if (a === 'dn' && i < T.length - 1) [T[i + 1], T[i]] = [T[i], T[i + 1]];
      else if (a === 'del') {
        T.splice(i, 1);
        toast(`「${t.t}」を目次から消しました`, () => {
          T.splice(i, 0, t);
          saveMeta();
          renderToc();
        });
      }
      saveMeta();
      renderToc();
      return;
    }
    if (b.dataset.i !== undefined) {
      const toc = S.meta.toc;
      const t = (toc || pdfOutline)![+b.dataset.i];
      const p = toc ? (t as TocItem).p : await destPage((t as OutlineItem).dest);
      if (p) {
        go(p, false);
        closeSideNarrow();
      }
    }
  });
  $('#p-toc').addEventListener('input', (e) => {
    const tg = e.target as HTMLInputElement;
    const row = tg.closest<HTMLElement>('.te');
    if (!row) return;
    const t = S.meta.toc![+row.dataset.i!];
    if (tg.classList.contains('tt')) t.t = tg.value;
    else {
      const v = parseNum(tg.value);
      if (v >= 1 && v <= S.N) t.p = v;
    }
    saveMeta();
  });
}
