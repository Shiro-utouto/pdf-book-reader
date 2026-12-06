import { expect, test } from '@playwright/test';
import { openBook, pageNo, settle, setup, waitPage } from './helpers';

test.beforeEach(async ({ page }) => setup(page));

test('検索（Ctrl+F）と強調表示', async ({ page }) => {
  await openBook(page);
  await page.keyboard.press('Control+f');
  await expect(page.locator('#qFind')).toBeFocused();
  await page.locator('#qFind').fill('Page 7 heading');
  await page.locator('#qFind').press('Enter');
  await expect(page.locator('#findStat')).toHaveText('1件見つかりました');
  await page.locator('#findList button').first().click();
  await expect(pageNo(page)).toHaveValue('6-7');
  await waitPage(page, 7);
  await expect(page.locator('#book .pg[data-p="7"] .textLayer span.hit').first()).toBeAttached();

  // 大文字小文字・全角を区別しない
  await page.locator('#qFind').fill('ＰＨＡＲＭＡＣＯＬＯＧＹ');
  await page.locator('#qFind').press('Enter');
  await expect(page.locator('#findStat')).toContainText('件見つかりました');
  expect(await page.locator('#findList button').count()).toBe(60); // 12ページ × 5件まで
});

test('目次：表示・移動・編集・元に戻す', async ({ page }) => {
  await openBook(page);
  await page.locator('#bSide').click();
  await page.getByRole('tab', { name: '目次' }).click();
  const toc = page.locator('#p-toc');
  await expect(toc.locator('.li')).toHaveText(['Chapter at page 1', 'Chapter at page 4', 'Chapter at page 8']);
  await toc.locator('.li', { hasText: 'page 8' }).click();
  await expect(pageNo(page)).toHaveValue('8-9');

  // 編集：見出しとページ番号の書き換え、階層、順番、削除
  await toc.getByRole('button', { name: '編集' }).click();
  await expect(toc.locator('.te')).toHaveCount(3);
  await toc.locator('.te').nth(1).locator('.tt').fill('第2章 薬物動態');
  await toc.locator('.te').nth(1).locator('.tp').fill('５');
  await toc.locator('.te').nth(1).getByRole('button', { name: '階層を下げる' }).click();
  await toc.locator('.te').nth(2).getByRole('button', { name: '上へ' }).click();
  await toc.locator('.te').nth(0).getByRole('button', { name: '削除' }).click();
  await toc.getByRole('button', { name: '完了' }).click();
  await expect(toc.locator('.li')).toHaveText(['p.8Chapter at page 8', 'p.5第2章 薬物動態']);
  // 今読んでいる章が太字
  await expect(toc.locator('.li.cur')).toContainText('Chapter at page 8');

  // このページを追加
  await page.keyboard.press('Escape');
  await pageNo(page).fill('10');
  await pageNo(page).press('Enter');
  await toc.getByRole('button', { name: '＋ このページを目次に追加' }).click();
  await expect(toc.locator('.te')).toHaveCount(3);
  await expect(toc.locator('.te').nth(2).locator('.tt')).toHaveValue('Page 10 heading');
  await toc.getByRole('button', { name: '完了' }).click();

  // 再読み込みしても残る
  await settle(page);
  await page.reload();
  await page.locator('#recent button').first().click();
  await page.locator('#bSide').click();
  await page.getByRole('tab', { name: '目次' }).click();
  await expect(toc.locator('.li')).toHaveCount(3);

  // PDFの元の目次に戻す
  await toc.getByRole('button', { name: '編集' }).click();
  await toc.getByRole('button', { name: 'PDFの元の目次に戻す' }).click();
  await expect(toc.locator('.li')).toHaveText(['Chapter at page 1', 'Chapter at page 4', 'Chapter at page 8']);
});

test('文字パネル：ページの文字を表示（見開きは p.N で切り替え）', async ({ page }) => {
  await openBook(page);
  await page.keyboard.press('ArrowRight');
  await page.locator('#bText').click();
  await expect(page.locator('#txtBox')).toContainText('Page 2 heading');
  await page.locator('#pChips button', { hasText: 'p.3' }).click();
  await expect(page.locator('#txtBox')).toContainText('Page 3 heading');
  await expect(page.locator('#bOcrL')).toBeHidden();
});
