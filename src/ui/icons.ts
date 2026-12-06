/* アイコン（Lucide、ISC ライセンス https://lucide.dev ）。使うものだけを取り込む */
import {
  BookOpen, BookOpenText, Bookmark, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Download, Eraser, FileDown, FilePlus2,
  HardDrive, Highlighter, Languages, Minus, MonitorDown, MousePointer2, PanelLeft, Plus, Search, SquareDashed, StickyNote, Trash2,
  Undo2, Upload, Volume2, X, ZoomIn, ExternalLink, Check, CircleAlert,
  type IconNode,
} from 'lucide';
import { esc } from '../util';

const ICONS: Record<string, IconNode> = {
  'book-open': BookOpen, 'book-open-text': BookOpenText, bookmark: Bookmark, 'chevron-down': ChevronDown, 'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight, 'chevron-up': ChevronUp, copy: Copy, download: Download, eraser: Eraser, 'file-down': FileDown,
  'file-plus-2': FilePlus2, 'hard-drive': HardDrive, highlighter: Highlighter, languages: Languages, minus: Minus, 'monitor-down': MonitorDown,
  'mouse-pointer-2': MousePointer2, 'panel-left': PanelLeft, plus: Plus, search: Search, 'square-dashed': SquareDashed,
  'sticky-note': StickyNote, trash: Trash2, undo: Undo2, upload: Upload, volume: Volume2, x: X, 'zoom-in': ZoomIn,
  external: ExternalLink, check: Check, alert: CircleAlert,
};

/** アイコンの SVG（文字列） */
export function icon(name: string, cls = 'i') {
  const node = ICONS[name];
  if (!node) return '';
  const inner = node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`).join('');
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
}

/** <i data-icon="名前"> を SVG に置き換える */
export function hydrateIcons(root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>('i[data-icon]')) el.outerHTML = icon(el.dataset.icon!);
}
