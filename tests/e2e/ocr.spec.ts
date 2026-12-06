import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pageNo, setup } from './helpers';

const MODELS = fileURLToPath(new URL('../fixtures/ndl-models/', import.meta.url));
const hasModels = existsSync(MODELS + 'parseq-ndl-24x768-100-tiny-153epoch-261124.onnx');

test.beforeEach(async ({ page }) => setup(page));

test('オフラインで：使い方ブック → 文字認識 → 文字の選択・検索', async ({ page, context }) => {
  test.setTimeout(180_000);
  // Service Worker が全部をキャッシュし終えるのを待ってからネットを切る
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#bSample')).toBeVisible();

  await page.locator('#bSample').click();
  await expect(page.locator('#pTot')).toHaveText('/ 6');
  await page.keyboard.press('ArrowRight');
  await expect(pageNo(page)).toHaveValue('2-3');
  // 画像だけのページなので文字レイヤーは空
  await expect(page.locator('#book .pg[data-p="2"]')).toHaveClass(/notext/);

  await page.locator('#bText').click();
  // 標準（tesseract）はアプリに辞書が入っているので、最初からオフラインで使える
  await page.locator('#ocrEng').selectOption('tess');
  await page.locator('#bOcrL').click();
  await expect(page.locator('#ocrSt')).toContainText('p.2 を読み取りました', { timeout: 150_000 });
  await expect(page.locator('#txtBox')).toContainText('ページ');
  // 透明な文字レイヤーができて、選べるようになる
  await expect(page.locator('#book .pg[data-p="2"] .textLayer span.oc').first()).toBeAttached();
  await expect(page.locator('#book .pg[data-p="2"]')).not.toHaveClass(/notext/);

  // 文字認識の結果も検索できる
  await page.keyboard.press('Control+f');
  await page.locator('#qFind').fill('スライダー');
  await page.locator('#qFind').press('Enter');
  await expect(page.locator('#findList button[data-p="2"]').first()).toBeVisible();
});

test('マニフェストとアイコン', async ({ page, request }) => {
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const m = await (await request.get(href!)).json();
  expect(m.name).toBe('PDFブックリーダー');
  expect(m.file_handlers[0].accept['application/pdf']).toContain('.pdf');
  for (const i of m.icons) expect((await request.get(i.src)).ok()).toBe(true);
});

test('高精度（NDLOCR-Lite）：モデルを用意して、使い方ブックを読み取る', async ({ page }) => {
  test.skip(!hasModels, 'tests/fixtures/ndl-models にモデルがないときは飛ばす（README 参照）');
  test.setTimeout(300_000);
  // モデルは本家 GitHub の代わりに手元のコピーを返す
  await page.route('https://raw.githubusercontent.com/ndl-lab/ndlocr-lite/**', (r) =>
    r.fulfill({ path: MODELS + r.request().url().split('/').pop(), contentType: 'application/octet-stream' }),
  );
  await page.locator('#bSample').click();
  await expect(page.locator('#pTot')).toHaveText('/ 6');
  await page.keyboard.press('ArrowRight');
  await page.locator('#bText').click();
  // 自動：日本語のページなので、英語ではなく高精度（日本語）を選び、その本に覚える
  await expect(page.locator('#ocrEng')).toHaveValue('auto');
  await page.locator('#bOcrL').click();
  await expect(page.locator('#ocrSt')).toContainText('p.2 を読み取りました', { timeout: 280_000 });
  await expect(page.locator('#ocrEng')).toHaveValue('ndl');
  await expect(page.locator('#txtBox')).toContainText('ページをめくる');
  await expect(page.locator('#txtBox')).toContainText('スライダー');
  await expect(page.locator('#ocrNote')).toContainText('保存済み');
  await expect(page.locator('#book .pg[data-p="2"] .textLayer span.oc').first()).toBeAttached();
});
