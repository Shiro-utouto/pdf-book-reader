import { S } from '../state';
import type { Bookmark, Mark, Note } from '../types';
import { $, $$, esc } from '../util';
import { go } from '../core/book';
import { saveFile } from '../ui/download';
import { closeSideNarrow } from './side';

/* ---------- メモ一覧（しおり・マーカー・付箋をページ順に）と Markdown 書き出し ---------- */

type Item = { k: 'bm'; p: number; b: Bookmark } | { k: 'mk'; p: number; m: Mark } | { k: 'nt'; p: number; n: Note };

function memoItems(): Item[] {
  const out: Item[] = [];
  for (const b of S.meta.bookmarks || []) out.push({ k: 'bm', p: b.p, b });
  for (const p in S.ann) {
    for (const m of S.ann[p].marks || []) out.push({ k: 'mk', p: +p, m });
    for (const n of S.ann[p].notes || []) out.push({ k: 'nt', p: +p, n });
  }
  return out.sort((a, b) => a.p - b.p);
}

export function renderMemo() {
  const it = memoItems();
  const sec = (k: Item['k'], h: string) => {
    const xs = it.filter((i) => i.k === k);
    return (
      `<h3>${h}（${xs.length}）</h3>` +
      (xs.length
        ? xs
            .map((i) => {
              const body =
                i.k === 'bm'
                  ? `<i class="sw" style="background:${esc(i.b.c)};border-radius:0"></i>${esc(i.b.n || '（名前なし）')}`
                  : i.k === 'mk'
                    ? `<i class="sw" style="background:${esc(i.m.c)}"></i>${esc(i.m.t ? i.m.t.slice(0, 80) : '（範囲マーカー）')}`
                    : `<i class="sw" style="background:${esc(i.n.c)}"></i>${esc(i.n.t ? i.n.t.slice(0, 120) : '（空の付箋）')}`;
              return `<button class="li" data-p="${i.p}" ${i.k === 'mk' ? `data-m="${esc(i.m.id)}"` : ''}><span class="pn">p.${i.p}</span>${body}</button>`;
            })
            .join('')
        : '<p class="emp">まだありません</p>')
    );
  };
  $('#memoList').innerHTML = S.pdf
    ? sec('bm', 'しおり') + sec('mk', 'マーカー') + sec('nt', '付箋')
    : '<p class="emp">本を開くと、しおり・マーカー・付箋の一覧がここに出ます。</p>';
}

export function memoMarkdown() {
  const it = memoItems();
  return [
    `# ${S.bookName}`,
    '',
    '## しおり',
    ...it.filter((i) => i.k === 'bm').map((i) => `- p.${i.p}　${i.b.n || ''}`),
    '',
    '## 目次',
    ...(S.meta.toc || []).map((t) => `${'  '.repeat(t.lv || 0)}- ${t.t}（p.${t.p}）`),
    '',
    '## マーカー',
    ...it.filter((i) => i.k === 'mk').map((i) => `- p.${i.p}　${i.m.t ? i.m.t.replace(/\n/g, ' ') : '（範囲マーカー）'}`),
    '',
    '## 付箋',
    ...it.filter((i) => i.k === 'nt').map((i) => `- p.${i.p}　${(i.n.t || '').replace(/\n/g, ' ／ ')}`),
    '',
  ].join('\n');
}

export function initMemo() {
  $('#memoList').onclick = async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-p]');
    if (!b) return;
    const p = +b.dataset.p!;
    await go(p, false);
    closeSideNarrow();
    if (b.dataset.m) setTimeout(() => $$(`.pg[data-p="${p}"] .mk i[data-id="${b.dataset.m}"]`).forEach((i) => i.classList.add('flash')), 80);
  };
  $('#bExport').onclick = () =>
    saveFile(S.bookName + '_メモ.md', new Blob([memoMarkdown()], { type: 'text/markdown' }), { description: 'Markdown', accept: { 'text/markdown': ['.md'] } });
}
