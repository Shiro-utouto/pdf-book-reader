// public/icons/icon.svg から PWA 用の PNG アイコンを作る（Playwright の Chromium で描く）
// 使い方: node scripts/make-icons.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const svg = readFileSync(join(dir, 'icon.svg'), 'utf8');
// マスク用は角丸なし・余白あり（OS が丸や四角に切り抜くため）
const maskable = svg.replace('rx="48"', 'rx="0"').replace('<path', '<g transform="translate(25.6 25.6) scale(.8)"><path').replace('</svg>', '</g></svg>');

const out = [
  ['icon-192.png', 192, svg],
  ['icon-512.png', 512, svg],
  ['icon-maskable-512.png', 512, maskable],
  ['apple-touch-icon.png', 180, maskable],
];

const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
const page = await browser.newPage();
for (const [name, size, src] of out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${src}`);
  await page.screenshot({ path: join(dir, name), omitBackground: true });
  console.log('wrote', name);
}
await browser.close();
