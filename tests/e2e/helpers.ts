import { expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const BOOK = fileURLToPath(new URL('../fixtures/book.pdf', import.meta.url));

/** 保存ダイアログ（showSaveFilePicker）を使わず、普通のダウンロードにする */
export async function setup(page: Page) {
  await page.addInitScript(() => {
    delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    // アニメなしの方がテストが安定する。アニメのテストでは個別に戻す
    if (!localStorage.getItem('hbr-g')) localStorage.setItem('hbr-g', JSON.stringify({ anim: false }));
  });
  await page.goto('/');
  // 文字（Web フォント）が読み込まれて、画面の大きさが落ち着くまで待つ
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

export async function openBook(page: Page) {
  await page.locator('#fileIn').setInputFiles(BOOK);
  await expect(page.locator('#ttl')).toHaveText('book');
  await expect(page.locator('#pTot')).toHaveText('/ 12');
  await waitPage(page, 1);
}

/** そのページが描画され、文字レイヤーができるまで待つ */
export async function waitPage(page: Page, p: number) {
  await expect(page.locator(`#book .slot .pg[data-p="${p}"] .textLayer span`).first()).toBeAttached();
}

export const pageNo = (page: Page) => page.locator('#pIn');

/** 文字の span をなぞって選ぶ */
export async function dragOverText(page: Page, p: number, line: number) {
  const span = page.locator(`#book .slot .pg[data-p="${p}"] .textLayer span`, { hasText: `Line ${line} of page ${p}` }).first();
  const b = (await span.boundingBox())!;
  await page.mouse.move(b.x + 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 5 });
  await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
}

/** IndexedDB に書き込まれるのを待つ（0.5秒まとめてから保存するため） */
export const settle = (page: Page) => page.waitForTimeout(1300);
