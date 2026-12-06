/* ---------- 翻訳（日⇄英） ----------
   1. Google 翻訳（ネットが必要）
   2. ブラウザに入っている翻訳（Chrome / Edge の Translator API。端末の中で動き、無料。オフラインのとき用）
   3. MyMemory（ネットが必要。1・2 がだめだったとき）
   選んだ文や、ページ全体を訳す。 */

export type Lang = 'ja' | 'en';
export type TResult = { text: string; via: string };

const jaRatio = (s: string) => {
  const m = s.match(/[぀-ヿ㐀-鿿]/g);
  return (m ? m.length : 0) / Math.max(1, s.replace(/\s/g, '').length);
};
/** 日本語が多ければ英語へ、そうでなければ日本語へ */
export const autoTarget = (s: string): Lang => (jaRatio(s) > 0.25 ? 'en' : 'ja');

/** 行の途中の改行（スキャンの行末）をつなぎ、段落の区切りだけ残す */
export function joinLines(s: string) {
  return s
    .replace(/-\n(?=[a-z])/g, '')
    .replace(/([^\n])\n(?!\n)/g, (_, a) => a + (/[぀-ヿ㐀-鿿]/.test(a) ? '' : ' '))
    .replace(/[ \t]+/g, ' ')
    .trim();
}

type TranslatorCtor = {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(o: { sourceLanguage: string; targetLanguage: string }): Promise<{ translate(s: string): Promise<string> }>;
};

async function viaBuiltIn(text: string, from: Lang, to: Lang) {
  const T = (self as unknown as { Translator?: TranslatorCtor }).Translator;
  if (!T) return null;
  const a = await T.availability({ sourceLanguage: from, targetLanguage: to });
  if (a === 'unavailable') return null;
  const t = await T.create({ sourceLanguage: from, targetLanguage: to });
  const out: string[] = [];
  for (const para of text.split(/\n{2,}/)) out.push(await t.translate(para));
  return out.join('\n\n');
}

/** 長い文を、文の切れ目でおよそ n 文字ごとに分ける */
function chunks(text: string, n: number) {
  const out: string[] = [];
  let cur = '';
  for (const part of text.split(/(?<=[.!?。！？]\s*|\n\n)/)) {
    if ((cur + part).length > n && cur) {
      out.push(cur);
      cur = '';
    }
    if (part.length > n) {
      for (let i = 0; i < part.length; i += n) out.push(part.slice(i, i + n));
    } else cur += part;
  }
  if (cur) out.push(cur);
  return out;
}

async function viaGoogle(text: string, from: Lang, to: Lang) {
  const out: string[] = [];
  for (const c of chunks(text, 1500)) {
    const u = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(c)}`;
    const r = await fetch(u);
    if (!r.ok) throw new Error('google ' + r.status);
    const j = (await r.json()) as [[string, string][]];
    out.push(j[0].map((x) => x[0]).join(''));
  }
  return out.join('');
}

async function viaMyMemory(text: string, from: Lang, to: Lang) {
  const out: string[] = [];
  for (const c of chunks(text, 480)) {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(c)}&langpair=${from}|${to}`);
    const j = (await r.json()) as { responseData?: { translatedText?: string }; responseStatus?: number };
    if (!r.ok || j.responseStatus !== 200 || !j.responseData?.translatedText) throw new Error('mymemory');
    out.push(j.responseData.translatedText);
  }
  return out.join(' ');
}

/** 訳す。to を省くと自動（日本語なら英語へ、それ以外は日本語へ） */
export async function translate(text: string, to: Lang = autoTarget(text)): Promise<TResult> {
  const src = joinLines(text);
  const from: Lang = to === 'ja' ? 'en' : 'ja';
  // 質の良い Google を先に。ネットがないときはブラウザの翻訳（端末内）
  const tries: [string, () => Promise<string | null>][] = [
    ['Google 翻訳', () => viaGoogle(src, from, to)],
    ['ブラウザの翻訳（端末内）', () => viaBuiltIn(src, from, to)],
    ['MyMemory', () => viaMyMemory(src, from, to)],
  ];
  let last: unknown = null;
  for (const [via, f] of tries) {
    try {
      const t = await f();
      if (t) return { text: t, via };
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error('翻訳できませんでした');
}

export const googleTranslateUrl = (text: string, to: Lang = autoTarget(text)) =>
  `https://translate.google.com/?sl=${to === 'ja' ? 'en' : 'ja'}&tl=${to}&text=${encodeURIComponent(joinLines(text).slice(0, 4000))}&op=translate`;
