import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dragOverText, openBook, pageNo, settle, setup, waitPage } from './helpers';

test.beforeEach(async ({ page }) => setup(page));

const pg = (p: number) => `#book .slot .pg[data-p="${p}"]`;

test('マーカー（文字・範囲）・付箋・しおりが保存され、再読み込み後も残る', async ({ page }) => {
  await openBook(page);
  await page.keyboard.press('ArrowRight'); // 2-3
  await waitPage(page, 2);

  // 選択ツール：文字を選ぶとメニュー → 色を押すとマーカー
  await dragOverText(page, 2, 3);
  await expect(page.locator('#pop')).toBeVisible();
  await page.locator('#pop .dot').nth(1).click();
  await expect(page.locator(`${pg(2)} .mk i`)).toHaveCount(1);

  // マーカーツール：なぞるだけで引ける
  await page.keyboard.press('h');
  await dragOverText(page, 2, 5);
  await expect(page.locator(`${pg(2)} .mk i`)).toHaveCount(2);

  // Shift＋ドラッグで範囲
  const box = (await page.locator(pg(3)).boundingBox())!;
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x + 50, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 380, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(page.locator(`${pg(3)} .mk i`)).toHaveCount(1);

  // 「範囲」ボタン（iPad 用）でも囲める
  await page.locator('#bRange').click();
  await page.mouse.move(box.x + 50, box.y + 450);
  await page.mouse.down();
  await page.mouse.move(box.x + 220, box.y + 500, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator(`${pg(3)} .mk i`)).toHaveCount(2);
  await page.locator('#bRange').click();

  // 付箋
  await page.keyboard.press('n');
  await page.mouse.click(box.x + 300, box.y + 200);
  await page.locator('#nTxt').fill('ミカエリス・メンテン式を復習');
  await page.locator('#pop [data-a="ok"]').click();
  await expect(page.locator(`${pg(3)} .note`)).toHaveCount(1);
  // 空のまま閉じた新しい付箋は消える
  await page.mouse.click(box.x + 300, box.y + 600);
  await page.locator('#pop [data-a="ok"]').click();
  await expect(page.locator(`${pg(3)} .note`)).toHaveCount(1);

  // しおり
  await page.keyboard.press('v');
  await page.keyboard.press('b');
  await page.locator('#bmN').fill('第1章のまとめ');
  await page.locator('#bmN').press('Enter');
  await expect(page.locator('#bBm')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`${pg(2)}.bm`)).toHaveCount(1);

  // メモ一覧
  await page.locator('#bSide').click();
  await page.getByRole('tab', { name: 'メモ' }).click();
  await expect(page.locator('#memoList')).toContainText('しおり（1）');
  await expect(page.locator('#memoList')).toContainText('マーカー（4）');
  await expect(page.locator('#memoList')).toContainText('付箋（1）');
  await expect(page.locator('#memoList')).toContainText('Line 3 of page 2');

  // 再読み込みしても残る
  await settle(page);
  await page.reload();
  await page.locator('#recent button').first().click();
  await expect(pageNo(page)).toHaveValue('2-3');
  await waitPage(page, 2);
  await expect(page.locator(`${pg(2)} .mk i`)).toHaveCount(2);
  await expect(page.locator(`${pg(3)} .mk i`)).toHaveCount(2);
  await expect(page.locator(`${pg(3)} .note`)).toHaveCount(1);
  await expect(page.locator(`${pg(2)}.bm`)).toHaveCount(1);

  // Markdown の書き出し
  await page.locator('#bSide').click();
  await page.getByRole('tab', { name: 'メモ' }).click();
  const dl = page.waitForEvent('download');
  await page.locator('#bExport').click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe('book_メモ.md');
  const md = readFileSync((await file.path())!, 'utf8');
  expect(md).toContain('# book');
  expect(md).toContain('- p.2　第1章のまとめ');
  expect(md).toContain('Line 3 of page 2');
  expect(md).toContain('ミカエリス・メンテン式を復習');
});

test('マーカーの色変え・消す・元に戻す、しおりを外す', async ({ page }) => {
  await openBook(page);
  await page.keyboard.press('h');
  await dragOverText(page, 1, 2);
  await expect(page.locator(`${pg(1)} .mk i`)).toHaveCount(1);
  await page.keyboard.press('v');
  const m = (await page.locator(`${pg(1)} .mk i`).boundingBox())!;
  await page.mouse.click(m.x + m.width / 2, m.y + m.height / 2);
  await expect(page.locator('#pop [data-a="del"]')).toBeVisible();
  await page.locator('#pop .dot').nth(3).click();
  await expect(page.locator(`${pg(1)} .mk i`)).toHaveAttribute('style', /rgb\(124, 196, 255\)|#7cc4ff/);
  await page.mouse.click(m.x + m.width / 2, m.y + m.height / 2);
  await page.locator('#pop [data-a="del"]').click();
  await expect(page.locator(`${pg(1)} .mk i`)).toHaveCount(0);
  await page.locator('#toastB').click();
  await expect(page.locator(`${pg(1)} .mk i`)).toHaveCount(1);

  await page.keyboard.press('b');
  await page.locator('#pop [data-a="del"]').click();
  await expect(page.locator('#bBm')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#toastB').click();
  await expect(page.locator('#bBm')).toHaveAttribute('aria-pressed', 'true');
  await page.locator(`${pg(1)} .rib`).click();
  await expect(page.locator('#bmN')).toBeVisible();
});

test('バックアップの書き出しと読み込み', async ({ page, context }) => {
  await openBook(page);
  await page.keyboard.press('h');
  await dragOverText(page, 1, 4);
  await expect(page.locator(`${pg(1)} .mk i`)).toHaveCount(1);
  await page.keyboard.press('b');
  await page.locator('#bmN').fill('表紙');
  await page.locator('#bmN').press('Enter');
  await settle(page);

  await page.locator('#bSide').click();
  const dl = page.waitForEvent('download');
  await page.locator('#bBackup').click();
  const file = await dl;
  const path = (await file.path())!;
  const json = JSON.parse(readFileSync(path, 'utf8'));
  expect(json.app).toBe('pdf-book-reader');
  expect(json.books).toHaveLength(1);
  expect(json.books[0].pages[0].marks).toHaveLength(1);

  // 別の端末のつもりで、全部消してから読み込む
  await page.close();
  const page2 = await context.newPage();
  await setup(page2);
  await page2.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('pdf-book-reader'); q.onsuccess = q.onerror = q.onblocked = r; }));
  await page2.reload();
  await page2.locator('#bSide').click();
  await expect(page2.locator('#libList')).toContainText('まだ本がありません');
  await page2.locator('#backupIn').setInputFiles(path);
  await expect(page2.locator('#toastT')).toContainText('1冊分の書き込みを読み込みました');
  await expect(page2.locator('#libList')).toContainText('ファイルを開き直すと続きから');
  await openBook(page2);
  await expect(page2.locator(`${pg(1)} .mk i`)).toHaveCount(1);
  await expect(page2.locator(`${pg(1)}.bm`)).toHaveCount(1);
});
