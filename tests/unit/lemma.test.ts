import { describe, expect, it } from 'vitest';
import { cleanWord, isEnglishWord, lemmaCandidates } from '../../src/core/lemma';
import { isJunk } from '../../src/core/binarize';
import { autoTarget, joinLines } from '../../src/features/translate';

describe('英単語の原形の候補', () => {
  const has = (w: string, base: string) => expect(lemmaCandidates(w)).toContain(base);
  it('複数形・過去形・-ing・比較級', () => {
    has('plates', 'plate');
    has('species', 'specie');
    has('colonies', 'colony');
    has('dishes', 'dish');
    has('incubated', 'incubate');
    has('stopped', 'stop');
    has('growing', 'grow');
    has('making', 'make');
    has('easier', 'easy');
    has('rapidly', 'rapid');
  });
  it('不規則変化', () => {
    has('bacteria', 'bacterium');
    has('media', 'medium');
    has('grew', 'grow');
  });
  it('記号を取り除く', () => {
    expect(cleanWord('“Agar,”')).toBe('Agar');
    expect(cleanWord("organism's")).toBe('organism');
    expect(isEnglishWord('Mueller-Hinton')).toBe(true);
    expect(isEnglishWord('寒天')).toBe(false);
    expect(isEnglishWord('two words')).toBe(false);
  });
});

describe('翻訳の前処理', () => {
  it('行末の改行をつなぎ、段落は残す', () => {
    expect(joinLines('This is a\nsentence that wra-\nps.\n\nNext')).toBe('This is a sentence that wraps.\n\nNext');
  });
  it('訳す向き', () => {
    expect(autoTarget('Agar plates')).toBe('ja');
    expect(autoTarget('寒天培地の保存')).toBe('en');
  });
});

describe('OCR のゴミ', () => {
  it('記号だけ・短くて自信がない語を捨てる', () => {
    expect(isJunk('|', 70)).toBe(true);
    expect(isJunk('i', 40)).toBe(true);
    expect(isJunk('agar', 90)).toBe(false);
    expect(isJunk('MHA', 55)).toBe(false);
  });
});
