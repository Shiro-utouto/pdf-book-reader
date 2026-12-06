import { G, S, saveG } from '../state';
import type { Mark, Note, OcrWord, PageAnn, Tool } from '../types';
import { $, $$, BMC, COLORS, debounce, esc, norm, r4, uidGen } from '../util';
import { mergeRects } from '../core/layout';
import { needSpace } from '../core/text';
import { dictSlot, fillDict, handleLookupClick, trSlot } from './lookup';
import { copy, dots, hidePop, pop, showPop, toast } from '../ui/pop';
import { savePage } from '../store/save';
import { renderMemo } from './memo';
import { getBm, bmPop } from './bookmarks';
import { next, prev } from '../core/book';

/* ---------- 書き込みの表示 ---------- */

export const A_ = (p: number): PageAnn => S.ann[p] || (S.ann[p] = { p, marks: [], notes: [], ocr: '', w: [] });

const mc = document.createElement('canvas').getContext('2d')!;

/** 端末OCRの単語から透明な文字レイヤーを作る（単語ごとの span に scaleX をかけて幅を合わせる） */
function drawOcr(el: HTMLElement, w: OcrWord[]) {
  const W = parseFloat(el.style.width);
  const H = parseFloat(el.style.height);
  let h = '';
  for (let i = 0; i < w.length; i++) {
    const [x, y, ww, hh, t, end, vert] = w[i];
    if (vert) {
      // 縦書きの行：縦に並べて、高さを行に合わせる
      const fs = Math.max(4, ww * W * 0.9);
      mc.font = `${fs}px sans-serif`;
      const len = Array.from(t).length * fs || 1;
      h += `<span class="oc v" style="left:${(x * W).toFixed(1)}px;top:${(y * H).toFixed(1)}px;font-size:${fs.toFixed(1)}px;transform:scaleY(${((hh * H) / len).toFixed(3)})">${esc(t)}</span><br>`;
      continue;
    }
    const nx = w[i + 1];
    const fs = Math.max(4, hh * H * 0.9);
    mc.font = `${fs}px sans-serif`;
    const mw = mc.measureText(t).width || 1;
    const sp = !end && nx && needSpace(t, nx[4]) ? ' ' : '';
    h += `<span class="oc" style="left:${(x * W).toFixed(1)}px;top:${(y * H).toFixed(1)}px;font-size:${fs.toFixed(1)}px;transform:scaleX(${((ww * W) / mw).toFixed(3)})">${esc(t + sp)}</span>${end ? '<br>' : ''}`;
  }
  el.querySelector('.textLayer')!.innerHTML = h;
}

export function drawAnn(el: HTMLElement) {
  const p = +el.dataset.p!;
  const a: Partial<PageAnn> = S.ann[p] || {};
  el.querySelector('.mk')!.innerHTML = (a.marks || [])
    .flatMap((m) =>
      m.r.map((r) => `<i data-id="${esc(m.id)}" style="left:${r[0] * 100}%;top:${r[1] * 100}%;width:${r[2] * 100}%;height:${r[3] * 100}%;background:${esc(m.c)}"></i>`),
    )
    .join('');
  el.querySelector('.nt')!.innerHTML = (a.notes || [])
    .map(
      (n) =>
        `<button class="note${n.t.trim() ? ' has' : ''}" data-id="${esc(n.id)}" style="left:${n.x * 100}%;top:${n.y * 100}%;--c:${esc(n.c)};max-width:min(36%,${Math.max(12, (1 - n.x) * 100 - 1.5).toFixed(1)}%)" title="${esc(n.t || '（空の付箋）')}" aria-label="付箋：${esc((n.t || '').slice(0, 40))}"><span>${esc(n.t)}</span></button>`,
    )
    .join('');
  if (el.dataset.pdftext === '0') {
    const w = a.w || [];
    const k = w.length + ':' + (w[0]?.[4] || '') + (w[w.length - 1]?.[4] || '');
    if (el.dataset.ocrk !== k) {
      el.dataset.ocrk = k;
      drawOcr(el, w);
      markHits(el);
    }
    el.classList.toggle('notext', !w.length);
  }
  const bm = getBm(p);
  const rb = el.querySelector<HTMLElement>('.rib')!;
  el.classList.toggle('bm', !!bm);
  if (bm) {
    rb.style.setProperty('--c', bm.c || BMC[0]);
    rb.title = bm.n || `しおり p.${p}`;
    rb.ariaLabel = `しおり：${bm.n || 'p.' + p}`;
  }
}

export const refresh = (p: number) => $$(`.pg[data-p="${p}"]`).forEach(drawAnn);

/** 検索語に一致した文字を強調する */
export function markHits(el: HTMLElement) {
  const q = norm(S.findQ);
  el.querySelectorAll('.textLayer span').forEach((s) => {
    const t = norm(s.textContent || '');
    s.classList.toggle('hit', !!q && !!t && (t.includes(q) || (t.length >= 2 && q.includes(t))));
  });
}

/* ---------- 道具 ---------- */

export function setTool(t: Tool) {
  S.tool = t;
  $$('#tools button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === t)));
  document.body.classList.remove('tool-select', 'tool-mark', 'tool-note', 'tool-erase');
  document.body.classList.add('tool-' + t);
  $('#cols').style.visibility = t === 'select' || t === 'erase' ? 'hidden' : 'visible';
  $('#bRange').hidden = t !== 'mark';
  hidePop();
}

export function setRange(on: boolean) {
  S.rangeMode = on;
  $('#bRange').setAttribute('aria-pressed', String(on));
  document.body.classList.toggle('range', on);
}

const pctIn = (pg: HTMLElement, x: number, y: number) => {
  const b = pg.getBoundingClientRect();
  return [(x - b.left) / b.width, (y - b.top) / b.height];
};

type SelInfo = { pg: HTMLElement; p: number; r: [number, number, number, number][]; text: string; x: number; y: number };

/** 選んだ文字の範囲を、ページに対する割合の四角にする */
function selInfo(): SelInfo | null {
  const sel = getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
  const n = sel.anchorNode!;
  const pg = (n.nodeType === 1 ? (n as Element) : n.parentElement)?.closest<HTMLElement>('.pg');
  if (!pg || !pg.closest('#book') || pg.closest('.leaf')) return null;
  const b = pg.getBoundingClientRect();
  const rs: [number, number, number, number][] = [];
  for (const r of sel.getRangeAt(0).getClientRects()) {
    const x = Math.max(r.left, b.left);
    const y = Math.max(r.top, b.top);
    const x2 = Math.min(r.right, b.right);
    const y2 = Math.min(r.bottom, b.bottom);
    if (x2 - x < 1 || y2 - y < 1) continue;
    rs.push([(x - b.left) / b.width, (y - b.top) / b.height, (x2 - x) / b.width, (y2 - y) / b.height]);
  }
  const m = mergeRects(rs);
  const text = sel.toString().replace(/\s*\n\s*/g, '\n').trim();
  if (!m.length) return null;
  const last = sel.getRangeAt(0).getBoundingClientRect();
  return { pg, p: +pg.dataset.p!, r: m, text, x: last.left + last.width / 2, y: last.bottom };
}

export function addMark(p: number, r: number[][], text: string, c = G.color) {
  const m: Mark = { id: uidGen(), r: r.map((a) => a.map(r4)) as Mark['r'], c, t: text || '' };
  A_(p).marks.push(m);
  refresh(p);
  savePage(p);
  renderMemo();
  return m;
}

/* ---------- ポップアップ ---------- */

function selPop(s: SelInfo) {
  // 英単語1つなら辞書をすぐ出す。文なら「翻訳」で訳す
  const p = showPop(
    s.x,
    s.y,
    `${dictSlot(s.text)}<div class="r">${dots()}</div><div class="r"><button class="btn" data-a="copy">コピー</button><button class="btn" data-a="tr">翻訳</button></div>${trSlot()}`,
  );
  p.classList.add('wide');
  fillDict(p, s.text);
  p.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (handleLookupClick(p, b, s.text)) return;
    if (b.dataset.c) {
      addMark(s.p, s.r, s.text, b.dataset.c);
      getSelection()?.removeAllRanges();
    } else if (b.dataset.a === 'copy') copy(s.text);
    hidePop();
  };
}

function markPop(p: number, m: Mark, x: number, y: number) {
  const po = showPop(
    x,
    y,
    `${m.t ? dictSlot(m.t) : ''}<div class="r">${dots(m.c)}</div><div class="r">${m.t ? '<button class="btn" data-a="copy">コピー</button><button class="btn" data-a="tr">翻訳</button>' : ''}<button class="btn" data-a="del">消す</button></div>${trSlot()}`,
  );
  po.classList.add('wide');
  if (m.t) fillDict(po, m.t);
  po.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (handleLookupClick(po, b, m.t)) return;
    const a = S.ann[p];
    if (b.dataset.c) {
      m.c = b.dataset.c;
      refresh(p);
      savePage(p);
      renderMemo();
    } else if (b.dataset.a === 'copy') copy(m.t);
    else if (b.dataset.a === 'del') {
      const i = a.marks.indexOf(m);
      a.marks.splice(i, 1);
      refresh(p);
      savePage(p);
      renderMemo();
      toast('マーカーを消しました', () => {
        a.marks.splice(i, 0, m);
        refresh(p);
        savePage(p);
        renderMemo();
      });
    }
    hidePop();
  };
}

export function openNote(p: number, id: string, btn: HTMLElement | null, x = 0, y = 0, fresh = false) {
  const a = A_(p);
  const n = a.notes.find((n) => n.id === id);
  if (!n) return;
  if (btn) {
    const r = btn.getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.bottom;
  }
  const po = showPop(
    x,
    y,
    `<h4>付箋 p.${p}</h4><textarea id="nTxt" placeholder="メモを書く">${esc(n.t)}</textarea><div class="r">${dots(n.c)}<span style="flex:1"></span><button class="btn" data-a="del">消す</button><button class="btn pri" data-a="ok">閉じる</button></div>`,
  );
  const ta = $<HTMLTextAreaElement>('#nTxt');
  setTimeout(() => ta.focus(), 0);
  po.oninput = () => {
    n.t = ta.value;
    savePage(p);
    debounce('memo', 400, renderMemo);
    refresh(p);
  };
  // 空のまま閉じた新しい付箋は消す
  po._close = () => {
    if (!n.t.trim() && fresh) {
      a.notes = a.notes.filter((x) => x !== n);
      refresh(p);
      savePage(p);
      renderMemo();
    }
  };
  po.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.dataset.c) {
      n.c = b.dataset.c;
      refresh(p);
      savePage(p);
      renderMemo();
    } else if (b.dataset.a === 'del') {
      const i = a.notes.indexOf(n);
      a.notes.splice(i, 1);
      po._close = null;
      hidePop();
      refresh(p);
      savePage(p);
      renderMemo();
      if (n.t)
        toast('付箋を消しました', () => {
          a.notes.splice(i, 0, n);
          refresh(p);
          savePage(p);
          renderMemo();
        });
    } else if (b.dataset.a === 'ok') hidePop();
  };
}

/* ---------- ページ上の操作（なぞる・囲む・貼る・スワイプ） ---------- */

export function initAnnotations() {
  $('#tools').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (b) setTool(b.dataset.t as Tool);
  };
  $('#bRange').onclick = () => setRange(!S.rangeMode);
  $('#cols').innerHTML = COLORS.map((c) => `<button data-c="${c}" style="--c:${c}" aria-label="色" aria-pressed="${c === G.color}"><i></i></button>`).join('');
  $('#cols').onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    G.color = b.dataset.c!;
    saveG();
    $$('#cols button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  };
  addEventListener('keydown', (e) => {
    if (e.key === 'Shift') document.body.classList.add('shift');
  });
  addEventListener('keyup', (e) => {
    if (e.key === 'Shift') document.body.classList.remove('shift');
  });
  addEventListener('blur', () => document.body.classList.remove('shift'));

  const stage = $('#stage');
  let drag: { pg: HTMLElement; x: number; y: number; t: HTMLElement; r?: number[] } | null = null;
  let swipe: { x: number; y: number; t: number } | null = null;

  /* 付箋をドラッグで動かす（少しでも動いたらドラッグ、動かなければクリックで開く） */
  let noteDrag: { el: HTMLElement; pg: HTMLElement; p: number; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null = null;
  let justDragged = false;
  stage.addEventListener('pointerdown', (e) => {
    const nb = (e.target as HTMLElement).closest<HTMLElement>('.note');
    if (!nb || S.tool === 'erase' || e.button > 0) return;
    const pg = nb.closest<HTMLElement>('.pg')!;
    const [x, y] = pctIn(pg, e.clientX, e.clientY);
    noteDrag = { el: nb, pg, p: +pg.dataset.p!, id: nb.dataset.id!, sx: e.clientX, sy: e.clientY, ox: x - parseFloat(nb.style.left) / 100, oy: y - parseFloat(nb.style.top) / 100, moved: false };
    nb.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    const d = noteDrag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5) return;
    d.moved = true;
    d.el.classList.add('dragging');
    const [x, y] = pctIn(d.pg, e.clientX, e.clientY);
    d.el.style.left = Math.min(0.97, Math.max(0, x - d.ox)) * 100 + '%';
    d.el.style.top = Math.min(0.97, Math.max(0, y - d.oy)) * 100 + '%';
  });
  const endNoteDrag = () => {
    const d = noteDrag;
    noteDrag = null;
    if (!d || !d.moved) return;
    const n = S.ann[d.p]?.notes.find((n) => n.id === d.id);
    if (n) {
      n.x = r4(parseFloat(d.el.style.left) / 100);
      n.y = r4(parseFloat(d.el.style.top) / 100);
      savePage(d.p);
      refresh(d.p);
    }
    justDragged = true;
    setTimeout(() => (justDragged = false), 0);
  };
  stage.addEventListener('pointerup', endNoteDrag);
  stage.addEventListener('pointercancel', endNoteDrag);

  /* 消しゴム：なぞったマーカー・付箋を消す。まとめて「元に戻す」できる */
  type Erased = { p: number; kind: 'mark' | 'note'; i: number; item: Mark | Note };
  let erasing: { pg: HTMLElement; done: Erased[] } | null = null;
  const eraseAt = (cx: number, cy: number) => {
    const er = erasing!;
    const pg = er.pg;
    const p = +pg.dataset.p!;
    const a = S.ann[p];
    if (!a) return;
    const b = pg.getBoundingClientRect();
    const rx = 10 / b.width;
    const ry = 10 / b.height;
    const [x, y] = [(cx - b.left) / b.width, (cy - b.top) / b.height];
    let changed = false;
    for (let i = a.marks.length - 1; i >= 0; i--) {
      const m = a.marks[i];
      if (m.r.some((r) => x + rx >= r[0] && x - rx <= r[0] + r[2] && y + ry >= r[1] && y - ry <= r[1] + r[3])) {
        er.done.push({ p, kind: 'mark', i, item: m });
        a.marks.splice(i, 1);
        changed = true;
      }
    }
    for (const nb of pg.querySelectorAll<HTMLElement>('.note')) {
      const r = nb.getBoundingClientRect();
      if (cx >= r.left - 6 && cx <= r.right + 6 && cy >= r.top - 6 && cy <= r.bottom + 6) {
        const i = a.notes.findIndex((n) => n.id === nb.dataset.id);
        if (i >= 0) {
          er.done.push({ p, kind: 'note', i, item: a.notes[i] });
          a.notes.splice(i, 1);
          changed = true;
        }
      }
    }
    if (changed) {
      refresh(p);
      savePage(p);
    }
  };
  stage.addEventListener('pointerdown', (e) => {
    if (S.tool !== 'erase' || e.button > 0) return;
    const pg = (e.target as HTMLElement).closest<HTMLElement>('.pg');
    if (!pg || !pg.dataset.p || pg.closest('.leaf,.pf-host')) return;
    e.preventDefault();
    erasing = { pg, done: [] };
    stage.setPointerCapture(e.pointerId);
    eraseAt(e.clientX, e.clientY);
  });
  stage.addEventListener('pointermove', (e) => {
    if (erasing) eraseAt(e.clientX, e.clientY);
  });
  const endErase = () => {
    const er = erasing;
    erasing = null;
    if (!er || !er.done.length) return;
    renderMemo();
    const nm = er.done.filter((d) => d.kind === 'mark').length;
    const nn = er.done.length - nm;
    toast(`${nm ? `マーカーを${nm}本` : ''}${nm && nn ? '・' : ''}${nn ? `付箋を${nn}枚` : ''}消しました`, () => {
      for (const d of [...er.done].reverse()) {
        const a = A_(d.p);
        if (d.kind === 'mark') a.marks.splice(d.i, 0, d.item as Mark);
        else a.notes.splice(d.i, 0, d.item as Note);
        refresh(d.p);
        savePage(d.p);
      }
      renderMemo();
    });
  };
  stage.addEventListener('pointerup', endErase);
  stage.addEventListener('pointercancel', endErase);

  stage.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.note,.rib') || S.tool === 'erase') return;
    const pg = t.closest<HTMLElement>('.pg');
    if (!pg || pg.closest('.leaf')) return;
    if (S.tool === 'mark' && (e.shiftKey || S.rangeMode || pg.classList.contains('notext'))) {
      e.preventDefault();
      const [x, y] = pctIn(pg, e.clientX, e.clientY);
      const tmp = document.createElement('i');
      tmp.className = 'tmp';
      tmp.style.background = G.color;
      pg.querySelector('.mk')!.append(tmp);
      drag = { pg, x, y, t: tmp };
      pg.setPointerCapture(e.pointerId);
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = pctIn(drag.pg, e.clientX, e.clientY);
    const r = [Math.min(x, drag.x), Math.min(y, drag.y), Math.abs(x - drag.x), Math.abs(y - drag.y)].map((v) => Math.min(1, Math.max(0, v)));
    drag.r = r;
    Object.assign(drag.t.style, { left: r[0] * 100 + '%', top: r[1] * 100 + '%', width: r[2] * 100 + '%', height: r[3] * 100 + '%' });
  });
  const endDrag = () => {
    if (!drag) return false;
    const d = drag;
    drag = null;
    d.t.remove();
    if (d.r && d.r[2] > 0.01 && d.r[3] > 0.005) addMark(+d.pg.dataset.p!, [d.r], '');
    return true;
  };
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerup', () => {
    if (endDrag()) return;
    setTimeout(() => {
      const s = selInfo();
      if (!s) return;
      if (S.tool === 'mark') {
        addMark(s.p, s.r, s.text);
        getSelection()?.removeAllRanges();
      } else if (S.tool === 'select') selPop(s);
    }, 0);
  });
  // タッチ端末では選択が終わったときに pointerup が来ないことがあるので、選択の変化も見る
  let selT: ReturnType<typeof setTimeout>;
  document.addEventListener('selectionchange', () => {
    if (!matchMedia('(pointer:coarse)').matches) return;
    clearTimeout(selT);
    selT = setTimeout(() => {
      const s = selInfo();
      if (!s) return;
      if (S.tool === 'select' && pop().hidden) selPop(s);
    }, 600);
  });

  stage.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (justDragged || S.tool === 'erase') return;
    const rb = t.closest<HTMLElement>('.rib');
    if (rb) {
      e.stopPropagation();
      const b = getBm(+rb.closest<HTMLElement>('.pg')!.dataset.p!);
      const r = rb.getBoundingClientRect();
      if (b) bmPop(b, r.left + r.width / 2, r.bottom);
      return;
    }
    const nb = t.closest<HTMLElement>('.note');
    if (nb) {
      e.stopPropagation();
      const pg = nb.closest<HTMLElement>('.pg')!;
      openNote(+pg.dataset.p!, nb.dataset.id!, nb);
      return;
    }
    const pg = t.closest<HTMLElement>('.pg');
    if (!pg || pg.closest('.leaf')) return;
    const p = +pg.dataset.p!;
    const [x, y] = pctIn(pg, e.clientX, e.clientY);
    if (S.tool === 'note') {
      const n = { id: uidGen(), x: r4(x), y: r4(y), c: G.color, t: '' };
      A_(p).notes.push(n);
      refresh(p);
      savePage(p);
      renderMemo();
      openNote(p, n.id, null, e.clientX, e.clientY, true);
      return;
    }
    if (S.tool === 'select' && getSelection()?.isCollapsed) {
      const m = (S.ann[p]?.marks || [])
        .slice()
        .reverse()
        .find((m) => m.r.some((r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]));
      if (m) markPop(p, m, e.clientX, e.clientY);
    }
  });

  // 横スワイプでめくる（選択ツールのとき、拡大していないとき）
  stage.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 1) swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
      else swipe = null;
    },
    { passive: true },
  );
  stage.addEventListener('touchend', (e) => {
    if (!swipe || S.tool !== 'select' || G.zoom > 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipe.x;
    const dy = t.clientY - swipe.y;
    const ok = Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - swipe.t < 700 && !!getSelection()?.isCollapsed;
    swipe = null;
    if (ok) (dx < 0 !== S.view.rtl ? next : prev)();
  });
}
