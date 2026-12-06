import { S } from '../state';
import type { BookMeta, PageAnn } from '../types';
import { $ } from '../util';
import { idb } from '../store/db';
import { flushAll, loadPages } from '../store/save';
import { saveFile } from '../ui/download';
import { toast } from '../ui/pop';
import { refresh } from './annotations';
import { renderMemo } from './memo';
import { renderToc } from './toc';
import { renderLib } from './shelf';
import { bmState } from './bookmarks';

/* ---------- バックアップ（書き込みを JSON で書き出す／読み込む）----------
   PDF本体は含めない（大きいため）。本は fingerprint で識別するので、同じPDFを開けば書き込みが戻る。 */

export type Backup = {
  app: 'pdf-book-reader';
  version: 1;
  exported: number;
  books: { fp: string; meta: BookMeta; pages: PageAnn[] }[];
};

export async function makeBackup(): Promise<Backup> {
  await flushAll();
  const keys = ((await idb.keys('kv')) || []).map(String);
  const books: Backup['books'] = [];
  for (const k of keys) {
    if (!k.startsWith('m:')) continue;
    const fp = k.slice(2);
    const meta = await idb.get<BookMeta>('kv', k);
    if (!meta) continue;
    const pages = Object.values(await loadPages(fp)).filter((a) => a.marks.length || a.notes.length || a.ocr || a.w.length);
    books.push({ fp, meta, pages });
  }
  return { app: 'pdf-book-reader', version: 1, exported: Date.now(), books };
}

const newer = (a?: BookMeta, b?: BookMeta) => (a?.updated || 0) >= (b?.updated || 0);

/** バックアップを読み込む。同じ本の書き込みは足し合わせる（同じ id はバックアップ側で上書き） */
export async function restoreBackup(data: Backup) {
  if (data?.app !== 'pdf-book-reader' || !Array.isArray(data.books)) throw new Error('format');
  const entries: [string, unknown][] = [];
  for (const b of data.books) {
    if (!b?.fp || !b.meta) continue;
    const cur = await idb.get<BookMeta>('kv', 'm:' + b.fp);
    const meta: BookMeta = cur
      ? {
          ...(newer(b.meta, cur) ? { ...cur, ...b.meta } : cur),
          bookmarks: mergeBy([...(cur.bookmarks || []), ...(b.meta.bookmarks || [])], (x) => String(x.p)),
          toc: newer(b.meta, cur) ? b.meta.toc : cur.toc,
        }
      : b.meta;
    entries.push(['m:' + b.fp, meta]);
    const have = await loadPages(b.fp);
    for (const pg of b.pages || []) {
      const old = have[pg.p];
      const merged: PageAnn = old
        ? {
            p: pg.p,
            marks: mergeBy([...old.marks, ...(pg.marks || [])], (x) => x.id),
            notes: mergeBy([...old.notes, ...(pg.notes || [])], (x) => x.id),
            ocr: pg.ocr || old.ocr,
            w: pg.w?.length ? pg.w : old.w,
          }
        : { p: pg.p, marks: pg.marks || [], notes: pg.notes || [], ocr: pg.ocr || '', w: pg.w || [] };
      entries.push([`p:${b.fp}:${pg.p}`, merged]);
    }
  }
  await idb.putMany('kv', entries);
  return data.books.length;
}

function mergeBy<T>(xs: T[], key: (x: T) => string) {
  const m = new Map<string, T>();
  for (const x of xs) m.set(key(x), x);
  return [...m.values()];
}

export function initBackup() {
  $('#bBackup').onclick = async () => {
    const b = await makeBackup();
    if (!b.books.length) {
      toast('まだ書き込みがありません');
      return;
    }
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    await saveFile(`ブックリーダー_バックアップ_${ymd}.json`, new Blob([JSON.stringify(b)], { type: 'application/json' }), {
      description: 'バックアップ',
      accept: { 'application/json': ['.json'] },
    });
  };
  $('#bRestore').onclick = () => $('#backupIn').click();
  $<HTMLInputElement>('#backupIn').onchange = async (e) => {
    const inp = e.target as HTMLInputElement;
    const f = inp.files?.[0];
    inp.value = '';
    if (!f) return;
    try {
      const n = await restoreBackup(JSON.parse(await f.text()));
      // 開いている本の書き込みも読み直す
      if (S.pdf && S.fp) {
        S.ann = await loadPages(S.fp);
        const m = await idb.get<BookMeta>('kv', 'm:' + S.fp);
        if (m) {
          S.meta.bookmarks = m.bookmarks || [];
          S.meta.toc = m.toc ?? null;
        }
        for (let p = 1; p <= S.N; p++) refresh(p);
        bmState();
        renderMemo();
        renderToc();
      }
      renderLib();
      toast(`${n}冊分の書き込みを読み込みました`);
    } catch (err) {
      console.error(err);
      toast('このファイルは読み込めませんでした');
    }
  };
}
