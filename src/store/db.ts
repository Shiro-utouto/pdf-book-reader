/* 端末内の保存（IndexedDB）。試作版と同じ形：
   books ストア … PDFの Blob と本棚の情報（keyPath: fp）
   kv ストア    … m:<fp>（本のメタ）と p:<fp>:<page>（ページの書き込み） */

type StoreName = 'books' | 'kv';
let P: Promise<IDBDatabase> | null = null;

const open = () =>
  P ||
  (P = new Promise((res, rej) => {
    const r = indexedDB.open('pdf-book-reader', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('books', { keyPath: 'fp' });
      r.result.createObjectStore('kv');
    };
    r.onsuccess = () => {
      // 別のタブがデータベースを作り直すときは、こちらの接続を閉じて邪魔しない
      r.result.onversionchange = () => {
        r.result.close();
        P = null;
      };
      res(r.result);
    };
    r.onerror = () => {
      P = null;
      rej(r.error);
    };
  }));

async function tx<T>(s: StoreName, m: IDBTransactionMode, fn: (o: IDBObjectStore) => IDBRequest | void): Promise<T> {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(s, m);
    const r = fn(t.objectStore(s));
    let out: T;
    if (r) r.onsuccess = () => (out = r.result);
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

const safe =
  <A extends unknown[], R>(f: (...a: A) => Promise<R>) =>
  (...a: A): Promise<R | undefined> =>
    f(...a).catch((e) => {
      console.warn('IndexedDB', e);
      return undefined;
    });

export const idb = {
  get: safe(<T = any>(s: StoreName, k: IDBValidKey) => tx<T>(s, 'readonly', (x) => x.get(k))),
  put: safe((s: StoreName, v: unknown, k?: IDBValidKey) => tx<IDBValidKey>(s, 'readwrite', (x) => (k === undefined ? x.put(v) : x.put(v, k)))),
  del: safe((s: StoreName, k: IDBValidKey) => tx<undefined>(s, 'readwrite', (x) => x.delete(k))),
  all: safe(<T = any>(s: StoreName) => tx<T[]>(s, 'readonly', (x) => x.getAll())),
  range: safe(<T = any>(s: StoreName, a: string, b: string) => tx<T[]>(s, 'readonly', (x) => x.getAll(IDBKeyRange.bound(a, b)))),
  keys: safe((s: StoreName) => tx<IDBValidKey[]>(s, 'readonly', (x) => x.getAllKeys())),
  /** 書き込みを1回のトランザクションでまとめて入れる（バックアップの読み込み用） */
  putMany: safe((s: StoreName, entries: [IDBValidKey, unknown][]) =>
    tx<undefined>(s, 'readwrite', (x) => {
      for (const [k, v] of entries) x.put(v, k);
    }),
  ),
};
