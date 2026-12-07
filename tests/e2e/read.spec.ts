import { expect, test } from '@playwright/test';
import { openBook, pageNo, setup, waitPage } from './helpers';

test.beforeEach(async ({ page }) => setup(page));

test('開く・めくる・見開き・ジャンプ', async ({ page }) => {
  await openBook(page);
  // 広い画面なので自動で見開き。表紙は単独
  await expect(page.locator('#book')).toHaveClass(/spread/);
  await expect(pageNo(page)).toHaveValue('1');
  await expect(page.locator('#book .slot.R .pg')).toHaveAttribute('data-p', '1');

  await page.keyboard.press('ArrowRight');
  await expect(pageNo(page)).toHaveValue('2-3');
  await expect(page.locator('#book .slot.L .pg')).toHaveAttribute('data-p', '2');
  await expect(page.locator('#book .slot.R .pg')).toHaveAttribute('data-p', '3');

  await page.keyboard.press('Space');
  await expect(pageNo(page)).toHaveValue('4-5');
  await page.keyboard.press('ArrowLeft');
  await expect(pageNo(page)).toHaveValue('2-3');
  await page.keyboard.press('End');
  await expect(pageNo(page)).toHaveValue('12');
  await page.keyboard.press('Home');
  await expect(pageNo(page)).toHaveValue('1');

  // 全角数字でジャンプ
  await pageNo(page).fill('８');
  await pageNo(page).press('Enter');
  await expect(pageNo(page)).toHaveValue('8-9');

  // 端のクリック
  await page.locator('#eR').click();
  await expect(pageNo(page)).toHaveValue('10-11');
  await page.locator('#eL').click();
  await expect(pageNo(page)).toHaveValue('8-9');

  // スライダー
  await page.locator('#rng').fill('6');
  await expect(pageNo(page)).toHaveValue('6-7');
});

test('1ページ表示・右綴じ・表紙・背景・拡大', async ({ page }) => {
  await openBook(page);
  await page.locator('#bView').click();
  await page.getByLabel('1ページ', { exact: true }).check();
  await expect(page.locator('#book')).not.toHaveClass(/spread/);
  await expect(page.locator('#book .slot.C .pg')).toHaveAttribute('data-p', '1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await expect(pageNo(page)).toHaveValue('2');

  // 見開き＋右綴じ：右のキーで戻る、ページの左右も入れ替わる
  await page.locator('#bView').click();
  await page.getByLabel('見開き', { exact: true }).check();
  await page.getByLabel('右綴じ（縦書き・マンガ）').check();
  await page.keyboard.press('Escape');
  await expect(page.locator('#book .slot.R .pg')).toHaveAttribute('data-p', '2');
  await expect(page.locator('#book .slot.L .pg')).toHaveAttribute('data-p', '3');
  await page.keyboard.press('ArrowLeft');
  await expect(pageNo(page)).toHaveValue('4-5');
  await page.keyboard.press('ArrowRight');
  await expect(pageNo(page)).toHaveValue('2-3');
  await expect(page.locator('#eL')).toHaveAttribute('aria-label', '次のページ');

  // 表紙を単独にしない
  await page.locator('#bView').click();
  await page.getByLabel('表紙（1ページ目）を単独で表示').uncheck();
  await page.keyboard.press('Escape');
  await expect(pageNo(page)).toHaveValue('1-2');

  // 背景（夜）と拡大
  await page.locator('#bView').click();
  await page.getByLabel('夜', { exact: true }).check();
  await expect(page.locator('body')).toHaveClass(/r-night/);
  const w0 = (await page.locator('#book').boundingBox())!.width;
  await page.locator('#pop').getByRole('button', { name: '拡大', exact: true }).click();
  await expect.poll(async () => (await page.locator('#book').boundingBox())!.width).toBeGreaterThan(w0 * 1.2);
  await page.getByRole('button', { name: '画面に合わせる' }).click();
  await page.keyboard.press('Escape');

  // 設定は本ごと・全体ごとに残る
  await page.waitForTimeout(1200);
  await page.reload();
  await page.locator('#recent button').first().click();
  await waitPage(page, 1);
  await expect(page.locator('body')).toHaveClass(/r-night/);
  await expect(pageNo(page)).toHaveValue('1-2');
  await expect(page.locator('#book .slot.R .pg')).toHaveAttribute('data-p', '1');
});

test('ページめくりのアニメ', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('hbr-g', JSON.stringify({ anim: true })));
  await page.reload();
  await openBook(page);
  await page.keyboard.press('ArrowRight');
  // めくっている間は StPageFlip の本が出る
  await expect(page.locator('#book .pf-host')).toHaveCount(1);
  await expect(page.locator('#book .pf-host')).toHaveCount(0, { timeout: 4000 });
  await expect(pageNo(page)).toHaveValue('2-3');
  // めくっている間の操作は待たされて、順に反映される
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(pageNo(page)).toHaveValue('6-7');
});

test('前回のページから再開・本棚', async ({ page }) => {
  await openBook(page);
  await pageNo(page).fill('10');
  await pageNo(page).press('Enter');
  await expect(pageNo(page)).toHaveValue('10-11');
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.locator('#recent button')).toContainText('book');
  await page.locator('#recent button').first().click();
  await expect(pageNo(page)).toHaveValue('10-11');

  // 本棚から外して元に戻す
  await page.locator('#bSide').click();
  await expect(page.locator('#libList .book-li')).toHaveCount(1);
  await page.locator('#libList [data-act="rm"]').click();
  await expect(page.locator('#libList .book-li')).toHaveCount(1); // 書き込み（メタ）は残るので「開き直すと続きから」になる
  await expect(page.locator('#libList')).toContainText('ファイルを開き直すと続きから');
  await page.locator('#toastB').click();
  await expect(page.locator('#libList [data-act="rm"]')).toHaveCount(1);
});

test('本がページの欄からはみ出さない（端が切れない）', async ({ page }) => {
  const fits = () =>
    page.evaluate(() => {
      const st = document.querySelector<HTMLElement>('#stage')!;
      const bk = document.querySelector('#book')!.getBoundingClientRect();
      const sr = st.getBoundingClientRect();
      return st.scrollWidth <= st.clientWidth && st.scrollHeight <= st.clientHeight && bk.left >= sr.left && bk.right <= sr.right && bk.bottom <= sr.bottom;
    });
  await openBook(page);
  for (const [w, h] of [[1440, 900], [1100, 900], [1024, 768], [820, 1180]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    await waitPage(page, 1);
    expect(await fits(), `${w}x${h}`).toBe(true);
  }
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.locator('#bText').click();
  await page.locator('#bSide').click();
  await page.waitForTimeout(700);
  expect(await fits(), 'パネルを開いたとき').toBe(true);
});

test('使い方ブック：文字がページの右端からはみ出さない', async ({ page }) => {
  await page.locator('#bSample').click();
  await expect(page.locator('#pTot')).toHaveText('/ 6');
  await page.locator('#bView').click();
  await page.getByLabel('1ページ', { exact: true }).check();
  await page.keyboard.press('Escape');
  for (let p = 2; p <= 6; p++) {
    await page.locator('#pIn').fill(String(p));
    await page.locator('#pIn').press('Enter');
    await expect(page.locator('#pIn')).toHaveValue(String(p));
    const c = page.locator(`#book .slot .pg[data-p="${p}"] canvas`);
    await expect(c).toBeAttached();
    // 右の余白（紙の幅の 5%）に、文字の色（濃い色）の点がないこと
    const dark = await c.evaluate((cv: HTMLCanvasElement) => {
      const x0 = Math.floor(cv.width * 0.95);
      const d = cv.getContext('2d')!.getImageData(x0, 0, cv.width - x0, cv.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 120 && d[i + 1] < 120 && d[i + 2] < 120) n++;
      return n;
    });
    expect(dark, `p.${p}`).toBe(0);
  }
});
