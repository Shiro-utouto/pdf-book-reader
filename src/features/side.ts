import { $, $$ } from '../util';
import { renderLib } from './shelf';
import { renderToc } from './toc';
import { renderThumbs } from './thumbs';

/* ---------- 左のサイドバー（本棚・目次・メモ・検索） ---------- */

export type Tab = 'lib' | 'pages' | 'toc' | 'memo' | 'find';

export function tab(t: Tab) {
  $$('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
  for (const k of ['lib', 'pages', 'toc', 'memo', 'find']) $('#p-' + k).hidden = k !== t;
  if (t === 'lib') renderLib();
  if (t === 'toc') renderToc();
  if (t === 'pages') renderThumbs();
}

export const openSide = (t?: Tab) => {
  $('#app').classList.add('so');
  if (t) tab(t);
};

/** 狭い画面ではサイドバーが本に重なるので、移動したら閉じる */
export const closeSideNarrow = () => {
  if (innerWidth <= 1100) $('#app').classList.remove('so');
};

export function initSide() {
  $('#bSide').onclick = () => {
    $('#app').classList.toggle('so');
  };
  $('.tabs').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (b) tab(b.dataset.tab as Tab);
  };
}
