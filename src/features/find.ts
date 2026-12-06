import { S } from '../state';
import { $, $$, esc, norm } from '../util';
import { pageText } from '../core/pdf';
import { clearElCache, go } from '../core/book';
import { markHits } from './annotations';
import { closeSideNarrow, openSide } from './side';

/* ---------- 検索（本全体。文字認識の結果も対象） ---------- */

let findRun = 0;

export async function find(q: string) {
  if (!S.pdf) return;
  q = q.trim();
  S.findQ = q;
  $$('#book .pg').forEach(markHits);
  clearElCache();
  const run = ++findRun;
  const list = $('#findList');
  const stat = $('#findStat');
  list.innerHTML = '';
  if (!q) {
    stat.textContent = '';
    return;
  }
  const nq = norm(q);
  let hits = 0;
  for (let p = 1; p <= S.N && run === findRun; p++) {
    if (p % 10 === 1) stat.textContent = `検索中… ${p} / ${S.N}ページ`;
    const raw = (await pageText(p)).normalize('NFKC');
    const flat = raw.replace(/\s+/g, '');
    const low = flat.toLowerCase();
    let i = low.indexOf(nq);
    let c = 0;
    while (i >= 0 && c < 5 && hits < 300) {
      const s = flat.slice(Math.max(0, i - 18), i);
      const m = flat.slice(i, i + nq.length);
      const a = flat.slice(i + nq.length, i + nq.length + 24);
      list.insertAdjacentHTML('beforeend', `<button class="li" data-p="${p}"><span class="pn">p.${p}</span>…${esc(s)}<mark>${esc(m)}</mark>${esc(a)}…</button>`);
      hits++;
      c++;
      i = low.indexOf(nq, i + nq.length);
    }
    if (p % 20 === 0) await new Promise((r) => setTimeout(r));
  }
  if (run === findRun)
    stat.textContent = hits
      ? `${hits}件見つかりました${hits >= 300 ? '（最初の300件）' : ''}`
      : '見つかりませんでした（画像だけのページは「文字認識」すると検索できます）';
}

export function resetFind() {
  findRun++;
  S.findQ = '';
  $('#findList').innerHTML = '';
  $('#findStat').textContent = '';
}

export function openFind() {
  openSide('find');
  $<HTMLInputElement>('#qFind').focus();
}

export function initFind() {
  $('#fFind').onsubmit = (e) => {
    e.preventDefault();
    find($<HTMLInputElement>('#qFind').value);
  };
  $('#findList').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-p]');
    if (b) {
      go(+b.dataset.p!, false);
      closeSideNarrow();
    }
  };
}
