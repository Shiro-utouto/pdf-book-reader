import { expect, test } from '@playwright/test';
import { dragOverText, openBook, pageNo, settle, setup, waitPage } from './helpers';

test.beforeEach(async ({ page }) => setup(page));

const pg = (p: number) => `#book .slot .pg[data-p="${p}"]`;

test('めくり：紙の角からめくるアニメ（見開き・1ページ・右綴じ）', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('hbr-g', JSON.stringify({ anim: true })));
  await page.reload();
  await openBook(page);
  await page.keyboard.press('ArrowRight');
  // めくっている間だけ StPageFlip の本が出る
  await expect(page.locator('#book .pf-host .stf__item').first()).toBeAttached();
  await expect(page.locator('#book .pf-host')).toHaveCount(0, { timeout: 4000 });
  await expect(pageNo(page)).toHaveValue('2-3');
  await expect(page.locator('#book .slot.L .pg')).toHaveAttribute('data-p', '2');

  // 1ページ表示：めくる紙（コピー）にもページの中身が描かれている
  await page.locator('#bView').click();
  await page.getByLabel('1ページ', { exact: true }).check();
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#book .pf-host canvas[data-copied]')).toBeAttached();
  const dark = await page.locator('#book .pf-host canvas[data-copied]').first().evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height / 3).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i] < 128) n++;
    return n;
  });
  expect(dark).toBeGreaterThan(50);
  await expect(page.locator('#book .pf-host')).toHaveCount(0, { timeout: 4000 });
  await expect(pageNo(page)).toHaveValue('3');

  // 右綴じ・見開き：→ キーで前に戻る（p.3 を含む 2-3 → 1）
  await page.locator('#bView').click();
  await page.getByLabel('見開き', { exact: true }).check();
  await page.getByLabel('右綴じ（縦書き・マンガ）').check();
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#book .pf-host')).toHaveCount(0, { timeout: 4000 });
  await expect(pageNo(page)).toHaveValue('1');
});

test('見開きの調整：白紙を入れる・取る・残る', async ({ page }) => {
  await openBook(page);
  await page.keyboard.press('ArrowRight');
  await expect(pageNo(page)).toHaveValue('2-3');
  await page.locator('#bView').click();
  await page.getByRole('button', { name: '＋ ここに白紙を入れる' }).click();
  // p.2 の前に白紙 → [白紙, 2] [3, 4] …
  await expect(page.locator('#book .slot.L .pg.blank')).toHaveCount(1);
  await expect(page.locator('#book .slot.R .pg')).toHaveAttribute('data-p', '2');
  await expect(pageNo(page)).toHaveValue('2');
  await page.keyboard.press('ArrowRight');
  await expect(pageNo(page)).toHaveValue('3-4');
  await page.keyboard.press('ArrowLeft');
  await waitPage(page, 2);

  await settle(page);
  await page.reload();
  await page.locator('#recent button').first().click();
  await expect(page.locator('#book .slot.L .pg.blank')).toHaveCount(1);

  // 白紙の上の「取る」
  await page.locator('#book .pg.blank').hover();
  await page.locator('#book .pg.blank .bk-rm').click();
  await expect(page.locator('#book .pg.blank')).toHaveCount(0);
  await expect(pageNo(page)).toHaveValue('2-3');
});

test('付箋：中身がページに出る・ドラッグで動かせる', async ({ page }) => {
  await openBook(page);
  await page.keyboard.press('n');
  const box = (await page.locator(pg(1)).boundingBox())!;
  await page.mouse.click(box.x + 100, box.y + 200);
  await page.locator('#nTxt').fill('ミカエリス・メンテン式\nKm と Vmax を復習する');
  await page.locator('#pop [data-a="ok"]').click();
  const note = page.locator(`${pg(1)} .note.has`);
  await expect(note).toContainText('Km と Vmax を復習する');
  const b1 = (await note.boundingBox())!;
  expect(b1.width).toBeGreaterThan(60);
  expect(b1.height).toBeGreaterThan(30);

  // ドラッグで移動（ポップアップは開かない）
  await page.keyboard.press('v');
  await page.mouse.move(b1.x + 10, b1.y + 10);
  await page.mouse.down();
  await page.mouse.move(b1.x + 80, b1.y + 150, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('#pop')).toBeHidden();
  const b2 = (await note.boundingBox())!;
  expect(b2.x - b1.x).toBeGreaterThan(60);
  expect(b2.y - b1.y).toBeGreaterThan(130);
  // クリックすると開く
  await note.click();
  await expect(page.locator('#nTxt')).toHaveValue(/ミカエリス/);
  await page.keyboard.press('Escape');

  // 動かした位置が残る
  await settle(page);
  await page.reload();
  await page.locator('#recent button').first().click();
  const b3 = (await page.locator(`${pg(1)} .note.has`).boundingBox())!;
  expect(Math.abs(b3.x - b2.x)).toBeLessThan(3);

  // 中身を出さない設定
  await page.locator('#bView').click();
  await page.getByLabel('付箋の中身をページに表示する').uncheck();
  await expect(page.locator('body')).toHaveClass(/notes-compact/);
  const b4 = (await page.locator(`${pg(1)} .note.has`).boundingBox())!;
  expect(b4.width).toBeLessThan(30);
});

test('消しゴム：なぞったマーカーを消して、元に戻せる', async ({ page }) => {
  await openBook(page);
  await page.keyboard.press('h');
  await dragOverText(page, 1, 2);
  await dragOverText(page, 1, 3);
  await dragOverText(page, 1, 8);
  await expect(page.locator(`${pg(1)} .mk i`)).toHaveCount(3);

  await page.keyboard.press('e');
  await expect(page.locator('#tools [data-t="erase"]')).toHaveAttribute('aria-pressed', 'true');
  const m2 = (await page.locator(`${pg(1)} .mk i`).nth(0).boundingBox())!;
  const m3 = (await page.locator(`${pg(1)} .mk i`).nth(1).boundingBox())!;
  // 2行目と3行目だけをなぞる
  await page.mouse.move(m2.x + 30, m2.y - 4);
  await page.mouse.down();
  await page.mouse.move(m2.x + 34, m3.y + m3.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(`${pg(1)} .mk i`)).toHaveCount(1);
  await expect(page.locator('#toastT')).toHaveText('マーカーを2本消しました');
  await page.locator('#toastB').click();
  await expect(page.locator(`${pg(1)} .mk i`)).toHaveCount(3);
});

test('拡大（ボタン・Ctrl+ホイール）と虫眼鏡', async ({ page }) => {
  await openBook(page);
  const w0 = (await page.locator('#book').boundingBox())!.width;
  await page.locator('#bZoomIn').click();
  await expect(page.locator('#bZoomPct')).toHaveText('125%');
  await expect.poll(async () => (await page.locator('#book').boundingBox())!.width).toBeGreaterThan(w0 * 1.2);
  // 描き直されて、文字レイヤーもある
  await waitPage(page, 1);

  // Ctrl+ホイールで拡大
  const st = (await page.locator('#stage').boundingBox())!;
  await page.mouse.move(st.x + st.width / 2, st.y + st.height / 2);
  await page.keyboard.down('Control');
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(async () => parseInt((await page.locator('#bZoomPct').textContent()) || '0')).toBeGreaterThan(150);
  await page.keyboard.press('0');
  await expect(page.locator('#bZoomPct')).toHaveText('100%');
  await waitPage(page, 1);

  // 虫眼鏡
  await page.keyboard.press('l');
  await expect(page.locator('#bLoupe')).toHaveAttribute('aria-pressed', 'true');
  const b = (await page.locator(pg(1)).boundingBox())!;
  await page.mouse.move(b.x + 120, b.y + 90);
  await page.mouse.move(b.x + 125, b.y + 95);
  await expect(page.locator('#loupe')).toBeVisible();
  // 虫眼鏡の間はマーカーなどを引かない
  await page.mouse.click(b.x + 125, b.y + 95);
  await expect(page.locator('#pop')).toBeHidden();
  await page.keyboard.press('l');
  await expect(page.locator('#loupe')).toBeHidden();
});
