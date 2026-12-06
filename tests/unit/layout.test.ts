import { describe, expect, it } from 'vitest';
import { computeLayout, mergeRects, sideMap, sideOf, spreadOf } from '../../src/core/layout';
import { cleanJa, needSpace } from '../../src/core/text';

describe('spreadOf（見開きの組み方）', () => {
  it('1ページ表示ならそのページだけ', () => {
    expect(spreadOf(5, 12, false, true)).toEqual([5]);
  });
  it('表紙単独：1ページ目は1枚、以降は偶数から始まる', () => {
    expect(spreadOf(1, 12, true, true)).toEqual([1]);
    expect(spreadOf(2, 12, true, true)).toEqual([2, 3]);
    expect(spreadOf(3, 12, true, true)).toEqual([2, 3]);
    expect(spreadOf(12, 12, true, true)).toEqual([12]);
  });
  it('表紙単独でなければ奇数から始まる', () => {
    expect(spreadOf(1, 12, true, false)).toEqual([1, 2]);
    expect(spreadOf(4, 12, true, false)).toEqual([3, 4]);
    expect(spreadOf(11, 11, true, false)).toEqual([11]);
  });
  it('範囲外は端に寄せる', () => {
    expect(spreadOf(0, 12, false, true)).toEqual([1]);
    expect(spreadOf(99, 12, false, true)).toEqual([12]);
  });
});

describe('sideOf（左右）', () => {
  it('左綴じ・表紙単独なら偶数ページが左', () => {
    expect(sideOf(2, true, false)).toBe('L');
    expect(sideOf(3, true, false)).toBe('R');
  });
  it('表紙単独でなければ奇数ページが左', () => {
    expect(sideOf(1, false, false)).toBe('L');
    expect(sideOf(2, false, false)).toBe('R');
  });
  it('右綴じなら入れ替える', () => {
    expect(sideOf(2, true, true)).toBe('R');
    expect(sideOf(3, true, true)).toBe('L');
  });
  it('sideMap', () => {
    expect(sideMap([2, 3], true, true, false)).toEqual({ L: 2, R: 3 });
    expect(sideMap([2, 3], true, true, true)).toEqual({ L: 3, R: 2 });
    expect(sideMap([1], true, true, false)).toEqual({ L: null, R: 1 });
    expect(sideMap([4], false, true, false)).toEqual({ C: 4 });
  });
});

describe('computeLayout', () => {
  it('横長の広い画面は自動で見開き', () => {
    expect(computeLayout(1400, 800, 'auto', 0.75, 1).spread).toBe(true);
    expect(computeLayout(700, 900, 'auto', 0.75, 1).spread).toBe(false);
    expect(computeLayout(700, 900, 'spread', 0.75, 1).spread).toBe(true);
    expect(computeLayout(1400, 800, 'single', 0.75, 1).spread).toBe(false);
  });
  it('拡大すると大きくなる', () => {
    const a = computeLayout(1000, 800, 'single', 0.75, 1);
    const b = computeLayout(1000, 800, 'single', 0.75, 2);
    expect(b.h).toBe(a.h * 2);
  });
});

describe('mergeRects（マーカーの範囲）', () => {
  it('同じ行で隣り合う四角を1つにまとめる', () => {
    const m = mergeRects([
      [0.1, 0.1, 0.1, 0.02],
      [0.205, 0.1, 0.1, 0.02],
      [0.1, 0.2, 0.3, 0.02],
    ]);
    expect(m).toHaveLength(2);
    expect(m[0][0]).toBeCloseTo(0.1);
    expect(m[0][2]).toBeCloseTo(0.205);
  });
});

describe('文字認識の整形', () => {
  it('日本語の文字の間の空白を取る', () => {
    expect(cleanJa('薬 物 動 態 学')).toBe('薬物動態学');
    expect(cleanJa('drug 動態')).toBe('drug 動態');
  });
  it('英数字の間だけ空白', () => {
    expect(needSpace('drug', 'binding')).toBe(true);
    expect(needSpace('薬', 'binding')).toBe(false);
  });
});
