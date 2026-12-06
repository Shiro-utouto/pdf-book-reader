import { S } from '../state';
import type { BookMeta, ShelfBook, View } from '../types';
import { $, BMC, esc } from '../util';
import { idb } from '../store/db';
import { flushAll, loadMeta, loadPages, setSt } from '../store/save';
import { clearTextCache, openPdf } from '../core/pdf';
import { buildBook, rebuildSeq } from '../core/book';
import { coverDataUrl, coverImg, resetThumbs } from './thumbs';
import { icon } from '../ui/icons';
import { toast } from '../ui/pop';
import { buildToc } from './toc';
import { renderMemo } from './memo';
import { resetFind } from './find';
import { renderPanel } from './panel';

/* ---------- 本棚と、PDFを開く ---------- */

type ShelfRow = { fp: string; name: string; pages: number; last: number; opened: number; has: boolean; cover?: string };

/** 本棚の一覧。PDFはないが書き込みだけある本（バックアップから読み込んだもの）も出す */
async function shelf(): Promise<ShelfRow[]> {
  const local = (await idb.all<ShelfBook>('books')) || [];
  const map = new Map<string, ShelfRow>();
  for (const b of local) {
    const m = await idb.get<BookMeta>('kv', 'm:' + b.fp);
    map.set(b.fp, { fp: b.fp, name: b.name, pages: b.pages, last: m?.last || 1, opened: b.opened, has: true, cover: b.cover });
  }
  const metas = (await idb.range<BookMeta & { fp?: string }>('kv', 'm:', 'm:\uffff')) || [];
  const keys = ((await idb.keys('kv')) || []).filter((k) => String(k).startsWith('m:')).map((k) => String(k).slice(2));
  // range と keys は同じ順（キー順）で返る
  metas.forEach((m, i) => {
    const fp = keys[i];
    if (fp && !map.has(fp) && m) map.set(fp, { fp, name: m.name, pages: m.pages, last: m.last || 1, opened: m.updated || 0, has: false });
  });
  return [...map.values()].sort((a, b) => (b.opened || 0) - (a.opened || 0));
}

export async function renderLib() {
  const list = await shelf();
  $('#libList').innerHTML = list.length
    ? list
        .map(
          (b) =>
            `<div class="book-li" data-fp="${esc(b.fp)}"><span class="bk-cv" data-act="open">${coverImg(b.cover)}</span><b data-act="open" title="${esc(b.name)}">${esc(b.name)}</b><div class="bar"><i style="width:${Math.round(((b.last || 1) / (b.pages || 1)) * 100)}%"></i></div><small>${b.last || 1} / ${b.pages || '?'}ページ${b.has ? '' : '・ファイルを開き直すと続きから'}</small>${b.has ? `<button class="ib" data-act="rm" data-tip="本棚から外す（書き込みは残ります）" aria-label="本棚から外す">${icon('x')}</button>` : ''}</div>`,
        )
        .join('')
    : '<p class="emp">まだ本がありません。</p>';
  $('#recent').innerHTML = list
    .filter((b) => b.has)
    .slice(0, 4)
    .map((b) => `<li><button data-fp="${esc(b.fp)}">${coverImg(b.cover)}<span class="rc-t"><b>${esc(b.name)}</b><small>${b.last || 1} / ${b.pages}ページ</small></span></button></li>`)
    .join('');
}

async function openFromShelf(fp: string) {
  const b = await idb.get<ShelfBook>('books', fp);
  if (b?.blob) openBlob(b.blob, b.name);
  else {
    toast('この端末にファイルがありません。PDFを選び直してください');
    $('#fileIn').click();
  }
}

export async function openBlob(blob: Blob, name?: string) {
  await flushAll();
  $('#loadMsg').hidden = false;
  $('#empty').hidden = true;
  try {
    const data = new Uint8Array(await blob.arrayBuffer());
    const doc = await openPdf(data);
    if (S.pdf) S.pdf.loadingTask.destroy();
    S.pdf = doc;
    clearTextCache();
    S.fp = doc.fingerprints[0] || '';
    S.N = doc.numPages;
    let title = '';
    try {
      title = ((await doc.getMetadata()).info as { Title?: string })?.Title || '';
    } catch {
      /* なし */
    }
    S.bookName = (name || title || '無題').replace(/\.pdf$/i, '');
    const p1 = (await doc.getPage(1)).getViewport({ scale: 1 });
    S.A = p1.width / p1.height;
    const old = await idb.get<ShelfBook>('books', S.fp);
    await idb.put('books', { fp: S.fp, name: S.bookName, pages: S.N, blob, opened: Date.now(), cover: old?.cover } satisfies ShelfBook);
    resetThumbs();
    // 本棚の表紙（はじめて開いたときだけ作る）
    if (!old?.cover)
      coverDataUrl()
        .then(async (cover) => {
          const b = await idb.get<ShelfBook>('books', S.fp);
          if (b) await idb.put('books', { ...b, cover });
          renderLib();
        })
        .catch(() => {});
    const m: Partial<BookMeta> = structuredClone((await loadMeta(S.fp)) || {});
    S.meta = {
      bookmarks: (m.bookmarks || []).map((b) => Object.assign({ c: BMC[0], n: '' }, b)),
      toc: Array.isArray(m.toc) ? m.toc : null,
      last: m.last || 1,
    };
    S.view = Object.assign({ mode: 'auto', cover: true, rtl: false } as View, m.view || {});
    S.view.blanks = (S.view.blanks || []).filter((b) => b >= 1 && b <= S.N + 1);
    rebuildSeq();
    S.ann = await loadPages(S.fp);
    $('#ttl').textContent = S.bookName;
    document.title = S.bookName + ' — PDFブックリーダー';
    ($('#rng') as HTMLInputElement).max = String(S.N);
    $('#pTot').textContent = '/ ' + S.N;
    $('#bExport').hidden = false;
    $('#eL').hidden = $('#eR').hidden = false;
    S.cur = Math.min(Math.max(1, m.last || 1), S.N);
    resetFind();
    buildBook();
    buildToc();
    renderMemo();
    renderLib();
    renderPanel();
    setSt('端末に保存済み');
  } catch (e) {
    console.error(e);
    $('#empty').hidden = !!S.pdf;
    toast((e as Error)?.name === 'PasswordException' ? 'パスワード付きのPDFは開けません' : 'このPDFは開けませんでした');
  } finally {
    $('#loadMsg').hidden = true;
  }
}

export function initShelf() {
  $('#bOpen').onclick = $('#bOpen2').onclick = () => $('#fileIn').click();
  $<HTMLInputElement>('#fileIn').onchange = (e) => {
    const inp = e.target as HTMLInputElement;
    const f = inp.files?.[0];
    inp.value = '';
    if (f) openBlob(f, f.name);
  };
  $('#libList').addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const row = t.closest<HTMLElement>('.book-li');
    if (!row) return;
    const a = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    const fp = row.dataset.fp!;
    if (a === 'open') openFromShelf(fp);
    if (a === 'rm') {
      const b = await idb.get<ShelfBook>('books', fp);
      await idb.del('books', fp);
      renderLib();
      toast(`「${b?.name || ''}」を本棚から外しました`, async () => {
        if (b) {
          await idb.put('books', b);
          renderLib();
        }
      });
    }
  });
  $('#recent').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-fp]');
    if (b) openFromShelf(b.dataset.fp!);
  });
}
