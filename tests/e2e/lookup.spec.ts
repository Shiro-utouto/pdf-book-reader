import { expect, test } from '@playwright/test';
import { openBook, pageNo, setup, waitPage } from './helpers';

test.beforeEach(async ({ page }) => setup(page));

test('単語をダブルクリック → 辞書（英和）・発音・翻訳', async ({ page }) => {
  // 翻訳は Google の代わりに決まった答えを返す（テストでネットに出ない）
  await page.route('https://translate.googleapis.com/**', (r) =>
    r.fulfill({ contentType: 'application/json', body: JSON.stringify([[['薬理学（テスト）', 'pharmacology', null, null]]]) }),
  );
  await openBook(page);
  const w = page.locator('#book .pg[data-p="1"] .textLayer span', { hasText: 'Line 1 of page 1' }).first();
  const b = (await w.boundingBox())!;
  // 「pharmacology」のあたりをダブルクリック（行の文字列のおよそ 45% あたり）
  await page.mouse.dblclick(b.x + b.width * 0.36, b.y + b.height / 2);
  const pop = page.locator('#pop');
  await expect(pop).toBeVisible();
  await expect(pop.locator('.lk-hd b')).toHaveText(/pharmacology|kinetics/);
  await expect(pop.locator('.lk-m li').first()).not.toBeEmpty();
  await expect(pop.locator('.lk-ln a', { hasText: 'Weblio' })).toHaveAttribute('href', /ejje\.weblio\.jp/);
  await pop.locator('[data-a="tr"]').click();
  await expect(pop.locator('.tr-t')).toHaveText('薬理学（テスト）');
  await expect(pop.locator('.trs')).toContainText('Google 翻訳');
});

test('ページ全体を訳す（文字パネル）', async ({ page }) => {
  await page.route('https://translate.googleapis.com/**', (r) =>
    r.fulfill({ contentType: 'application/json', body: JSON.stringify([[['ページ見出し', 'x', null, null]]]) }),
  );
  await openBook(page);
  await page.locator('#bText').click();
  await expect(page.locator('#txtBox')).toContainText('Page 1 heading');
  await page.locator('#bTrPage').click();
  await expect(page.locator('#trBox')).toContainText('ページ見出し');
  await expect(page.locator('#trVia')).toHaveText('Google 翻訳');
});

test('選択肢にフォーカスが残っていても、→ キーでめくれる（値は変わらない）', async ({ page }) => {
  await openBook(page);
  await page.locator('#bText').click();
  await page.locator('#ocrEng').focus();
  await page.keyboard.press('ArrowRight');
  await expect(pageNo(page)).toHaveValue('2-3');
  await expect(page.locator('#ocrEng')).toHaveValue('auto');
  await page.locator('#rng').focus();
  await page.keyboard.press('ArrowRight');
  await expect(pageNo(page)).toHaveValue('4-5');
});

test('ページ一覧とスライダーの見本', async ({ page }) => {
  await openBook(page);
  await page.locator('#bSide').click();
  await page.getByRole('tab', { name: 'ページ' }).click();
  await expect(page.locator('#thumbs .th')).toHaveCount(12);
  await expect(page.locator('#thumbs .th.cur')).toHaveCount(1);
  await page.locator('#thumbs .th[data-p="7"]').click();
  await expect(pageNo(page)).toHaveValue('6-7');
  await waitPage(page, 7);
  await expect(page.locator('#thumbs .th.cur')).toHaveCount(2);
  await page.locator('#rng').hover();
  await expect(page.locator('#peek')).toBeVisible();
  await expect(page.locator('#peek img')).toHaveAttribute('src', /^blob:/);
});
