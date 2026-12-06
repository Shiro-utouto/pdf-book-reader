import { esc } from '../util';
import { isEnglishWord, cleanWord } from '../core/lemma';
import { lookup, lookupLinks, speak } from './dict';
import { googleTranslateUrl, translate } from './translate';
import { repositionPop } from '../ui/pop';
import { icon } from '../ui/icons';

/* ---------- ポップアップの中の「辞書」と「翻訳」 ---------- */

export const isWord = (s: string) => isEnglishWord(s.trim());

/** 辞書の欄（単語のとき）。ポップアップの HTML に入れてから fillDict で中身を入れる */
export const dictSlot = (text: string) => (isWord(text) ? `<div class="lk" aria-live="polite"><p class="lk-st">辞書を引いています…</p></div>` : '');
export const trSlot = () => `<div class="trs" hidden aria-live="polite"></div>`;

export async function fillDict(root: HTMLElement, text: string) {
  const box = root.querySelector<HTMLElement>('.lk');
  if (!box) return;
  const w = cleanWord(text);
  try {
    const hits = await lookup(w);
    const links = lookupLinks(w)
      .map((l) => `<a href="${l.url}" target="_blank" rel="noopener">${l.label}</a>`)
      .join('');
    box.innerHTML =
      `<div class="lk-hd"><b>${esc(w)}</b><button class="ib lk-say" data-a="say" title="発音を聞く" aria-label="発音を聞く">${icon('volume')}</button></div>` +
      (hits.length
        ? hits
            .map(
              (h) =>
                `${hits.length > 1 || h.head.toLowerCase() !== w.toLowerCase() ? `<p class="lk-h">${esc(h.head)}</p>` : ''}<ol class="lk-m">${h.means
                  .slice(0, 6)
                  .map((m) => `<li>${esc(m)}</li>`)
                  .join('')}</ol>`,
            )
            .join('')
        : `<p class="lk-st">辞書に見つかりませんでした。下の「翻訳」かリンクで調べられます。</p>`) +
      `<div class="lk-ln">${links}</div>`;
  } catch {
    box.innerHTML = `<p class="lk-st">辞書を読み込めませんでした。</p>`;
  }
  repositionPop();
}

export async function fillTranslation(root: HTMLElement, text: string) {
  const box = root.querySelector<HTMLElement>('.trs');
  if (!box) return;
  box.hidden = false;
  box.innerHTML = `<p class="lk-st">翻訳しています…</p>`;
  repositionPop();
  try {
    const r = await translate(text);
    box.innerHTML = `<p class="tr-t">${esc(r.text)}</p><p class="lk-st">${esc(r.via)}・<a href="${googleTranslateUrl(text)}" target="_blank" rel="noopener">Google 翻訳で開く</a></p>`;
  } catch {
    box.innerHTML = `<p class="lk-st">翻訳できませんでした（ネットにつながっていないかもしれません）。<a href="${googleTranslateUrl(text)}" target="_blank" rel="noopener">Google 翻訳で開く</a></p>`;
  }
  repositionPop();
}

/** ポップアップの中の「発音」「翻訳」ボタン。扱ったら true */
export function handleLookupClick(root: HTMLElement, b: HTMLElement, text: string) {
  if (b.dataset.a === 'say') {
    speak(cleanWord(text) || text);
    return true;
  }
  if (b.dataset.a === 'tr') {
    b.setAttribute('disabled', '');
    fillTranslation(root, text);
    return true;
  }
  return false;
}
