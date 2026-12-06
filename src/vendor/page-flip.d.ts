// page-flip (StPageFlip) のうち、このアプリで使う部分だけの型
export type FlipCorner = 'top' | 'bottom';
export class PageFlip {
  constructor(el: HTMLElement, setting: Record<string, number | string | boolean>);
  loadFromHTML(items: HTMLElement[]): void;
  flipNext(corner?: FlipCorner): void;
  flipPrev(corner?: FlipCorner): void;
  on(event: 'flip' | 'changeState' | 'init', cb: (e: { data: unknown }) => void): this;
  getCurrentPageIndex(): number;
  destroy(): void;
}
