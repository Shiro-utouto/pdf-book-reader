/* 文字認識の結果を整える（画面に依存しない。単体テストあり） */

const CJK = '\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef';
const CJK_GAP = new RegExp(`([${CJK}])\\s+(?=[${CJK}])`, 'g');

/** 日本語の結果は文字の間に空白が入るので取り除く */
export const cleanJa = (t: string) => t.replace(CJK_GAP, '$1');

/** 英数字どうしの間だけ空白を入れる */
export const needSpace = (a: string, b: string) => /[A-Za-z0-9.,;:)]$/.test(a) && /^[A-Za-z0-9(]/.test(b);
