import { S, lastOf } from '../state';
import type { BookMeta, PageAnn } from '../types';
import { $, debounce, flushDebounced } from '../util';
import { idb } from './db';

/* 同じページへの書き込みは0.5秒まとめてから保存。画面を閉じるときは待たずにすぐ保存する。 */

export const loadMeta = (fp: string) => idb.get<BookMeta>('kv', 'm:' + fp);

export async function loadPages(fp: string) {
  const out: Record<number, PageAnn> = {};
  const arr = await idb.range<PageAnn>('kv', 'p:' + fp + ':', 'p:' + fp + ':￿');
  for (const v of arr || []) if (v && v.p) out[v.p] = { p: v.p, marks: v.marks || [], notes: v.notes || [], ocr: v.ocr || '', w: v.w || [] };
  return out;
}

export function savePage(p: number) {
  setSt('保存中…');
  debounce('p' + p, 500, () => writePage(p));
}

/** 保存を待っているページ（テストと「すぐ保存」用） */
let pending: Promise<unknown> = Promise.resolve();
function writePage(p: number, fp = S.fp) {
  const a = S.ann[p];
  if (!fp || !a) return;
  const body: PageAnn = { p, marks: a.marks || [], notes: a.notes || [], ocr: a.ocr || '', w: a.w || [] };
  pending = pending.then(() => idb.put('kv', body, 'p:' + fp + ':' + p)).then(() => setSt('保存しました'));
}

export function saveMeta() {
  debounce('meta', 900, writeMeta);
}
function writeMeta() {
  const fp = S.fp;
  if (!fp) return;
  const body: BookMeta = {
    name: S.bookName,
    pages: S.N,
    last: S.cur,
    bookmarks: S.meta.bookmarks || [],
    toc: S.meta.toc || null,
    view: { mode: S.view.mode, cover: S.view.cover, rtl: S.view.rtl, blanks: S.view.blanks || [], ocr: S.view.ocr },
    updated: Date.now(),
  };
  pending = pending.then(() => idb.put('kv', body, 'm:' + fp));
}

/** 待っている保存をすべてすぐ書き込み、書き終わるまで待つ */
export function flushAll() {
  flushDebounced(
    (k) => k === 'meta' || /^p\d+$/.test(k),
    (k) => (k === 'meta' ? writeMeta() : writePage(+k.slice(1))),
  );
  return pending;
}

let stT: ReturnType<typeof setTimeout>;
export function setSt(t: string) {
  const el = $('#st');
  el.textContent = t;
  clearTimeout(stT);
  if (t === '保存しました') stT = setTimeout(() => (el.textContent = S.pdf ? `${Math.round((lastOf() / S.N) * 100)}%・端末に保存済み` : '端末に保存済み'), 1500);
}

addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushAll();
});
addEventListener('pagehide', () => flushAll());

/** ブラウザに「消さないで」と頼む（iPad の Safari 対策） */
export async function requestPersist() {
  const el = $('#persistSt');
  try {
    if (!navigator.storage?.persist) return;
    const ok = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    const est = await navigator.storage.estimate?.();
    const mb = est?.usage ? `（使用量 約${Math.max(1, Math.round(est.usage / 1048576))}MB）` : '';
    el.textContent = ok
      ? `この端末に保存しています。ブラウザが自動で消すことはありません${mb}。`
      : `この端末に保存しています${mb}。長く使わないとブラウザに消されることがあるので、ときどきバックアップを書き出してください。iPad はホーム画面に追加して使うと安心です。`;
  } catch {
    /* 対応していないブラウザ */
  }
}
