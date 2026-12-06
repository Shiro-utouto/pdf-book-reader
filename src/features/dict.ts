import { cleanWord, lemmaCandidates } from '../core/lemma';

/* ---------- 英和辞書（EJDict-hand、パブリックドメイン） ----------
   https://github.com/kujirahand/EJDict 。public/dict/ejdict/ にアルファベットごとのファイルがあり、
   引くときに、その頭文字のファイルだけ読む（アプリと一緒にオフライン用に保存される）。 */

const letters = new Map<string, Promise<Map<string, { head: string; mean: string }>>>();

function loadLetter(l: string) {
  if (!letters.has(l))
    letters.set(
      l,
      fetch(import.meta.env.BASE_URL + `dict/ejdict/${l}.txt`)
        .then((r) => {
          if (!r.ok) throw new Error('辞書を読み込めませんでした');
          return r.text();
        })
        .then((t) => {
          const m = new Map<string, { head: string; mean: string }>();
          for (const line of t.split('\n')) {
            const tab = line.indexOf('\t');
            if (tab < 0) continue;
            const heads = line.slice(0, tab);
            const mean = line.slice(tab + 1).trim();
            for (const h of heads.split(',')) {
              const k = h.trim();
              if (!k) continue;
              const e = { head: heads.split(',')[0].trim(), mean };
              if (!m.has(k)) m.set(k, e);
              if (!m.has(k.toLowerCase())) m.set(k.toLowerCase(), e);
            }
          }
          return m;
        })
        .catch((e) => {
          letters.delete(l);
          throw e;
        }),
    );
  return letters.get(l)!;
}

export type DictHit = { word: string; head: string; means: string[] };

/** 単語を引く。原形の候補を順に試して、見つかったもの（最大2つ：そのままの形と原形）を返す */
export async function lookup(raw: string): Promise<DictHit[]> {
  const w = cleanWord(raw);
  if (!w) return [];
  const hits: DictHit[] = [];
  const seen = new Set<string>();
  for (const c of lemmaCandidates(w)) {
    const l = c[0]?.toLowerCase();
    if (!l || !/[a-z]/.test(l)) continue;
    const m = await loadLetter(l);
    const e = m.get(c) || m.get(c.toLowerCase());
    if (e && !seen.has(e.head + e.mean)) {
      seen.add(e.head + e.mean);
      hits.push({ word: c, head: e.head, means: splitMeans(e.mean) });
      if (hits.length >= 2) break;
    }
  }
  return hits;
}

/** 「A / B / C」を意味ごとに分ける。「=A」は「A と同じ」 */
function splitMeans(s: string) {
  return s
    .split(' / ')
    .map((x) => x.trim().replace(/^=/, '＝'))
    .filter(Boolean);
}

/** 発音（ブラウザの読み上げ。オフラインでも使える） */
export function speak(text: string) {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.9;
    speechSynthesis.speak(u);
  } catch {
    /* 読み上げに対応していない */
  }
}

/** 外の辞書・検索で開く */
export const lookupLinks = (w: string) => {
  const q = encodeURIComponent(w);
  return [
    { label: 'Weblio', url: `https://ejje.weblio.jp/content/${q}` },
    { label: '英辞郎', url: `https://eow.alc.co.jp/search?q=${q}` },
    { label: 'Google', url: `https://www.google.com/search?q=${q}+%E6%84%8F%E5%91%B3` },
  ];
};
