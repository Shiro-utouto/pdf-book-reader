/* 英単語の「元の形」の候補（画面に依存しない。単体テストあり）
   辞書に載っているのは原形なので、複数形・過去形・-ing などから原形を推測する。正確な活用表ではなく、候補を順に試すためのもの。 */

const IRREGULAR: Record<string, string> = {
  was: 'be', were: 'be', been: 'be', is: 'be', are: 'be', am: 'be', has: 'have', had: 'have', did: 'do', does: 'do', done: 'do',
  went: 'go', gone: 'go', made: 'make', taken: 'take', took: 'take', given: 'give', gave: 'give', found: 'find', grown: 'grow', grew: 'grow',
  shown: 'show', known: 'know', knew: 'know', seen: 'see', saw: 'see', written: 'write', wrote: 'write', kept: 'keep', left: 'leave',
  held: 'hold', brought: 'bring', thought: 'think', bought: 'buy', caught: 'catch', taught: 'teach', felt: 'feel', meant: 'mean',
  children: 'child', men: 'man', women: 'woman', feet: 'foot', teeth: 'tooth', mice: 'mouse', data: 'datum', media: 'medium',
  bacteria: 'bacterium', criteria: 'criterion', phenomena: 'phenomenon', analyses: 'analysis', hypotheses: 'hypothesis',
  fungi: 'fungus', nuclei: 'nucleus', stimuli: 'stimulus', better: 'good', best: 'good', worse: 'bad', worst: 'bad',
};

/** 単語の前後の記号を取り、小文字にする（ハイフンやアポストロフィは中だけ残す） */
export function cleanWord(w: string) {
  return w
    .normalize('NFKC')
    .replace(/[’‘]/g, "'")
    .replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '')
    .replace(/'s$/i, '');
}

/** 辞書で引く順の候補 */
export function lemmaCandidates(word: string): string[] {
  const w = cleanWord(word);
  if (!w) return [];
  const low = w.toLowerCase();
  const out = [w, low];
  if (IRREGULAR[low]) out.push(IRREGULAR[low]);
  const add = (s: string) => s.length >= 2 && out.push(s);
  const dbl = (s: string) => (/([b-df-hj-np-tv-z])\1$/.test(s) ? s.slice(0, -1) : null);
  if (low.endsWith('ies')) add(low.slice(0, -3) + 'y');
  if (low.endsWith('ves')) {
    add(low.slice(0, -3) + 'f');
    add(low.slice(0, -3) + 'fe');
  }
  if (/(s|x|z|ch|sh)es$/.test(low)) add(low.slice(0, -2));
  if (low.endsWith('s') && !low.endsWith('ss')) add(low.slice(0, -1));
  if (low.endsWith('ied')) add(low.slice(0, -3) + 'y');
  if (low.endsWith('ed')) {
    const b = low.slice(0, -2);
    add(b);
    add(b + 'e');
    const d = dbl(b);
    if (d) add(d);
  }
  if (low.endsWith('ing')) {
    const b = low.slice(0, -3);
    add(b);
    add(b + 'e');
    const d = dbl(b);
    if (d) add(d);
  }
  if (low.endsWith('ier')) add(low.slice(0, -3) + 'y');
  if (low.endsWith('iest')) add(low.slice(0, -4) + 'y');
  if (low.endsWith('er')) add(low.slice(0, -2));
  if (low.endsWith('est')) add(low.slice(0, -3));
  if (low.endsWith('ly')) {
    add(low.slice(0, -2));
    if (low.endsWith('ily')) add(low.slice(0, -3) + 'y');
  }
  // ハイフンつきの語は、つながりのまま・前の語・後ろの語
  if (low.includes('-')) out.push(low.replace(/-/g, ' '), ...low.split('-'));
  return [...new Set(out)];
}

/** 英単語1つ（ハイフン・アポストロフィ可）か */
export const isEnglishWord = (s: string) => /^[A-Za-z][A-Za-z'’-]{0,40}$/.test(cleanWord(s));
