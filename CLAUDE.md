# PDFブックリーダー（作り直しプロジェクト）

勉強用のPDFビューア。PDFを本のようにめくって読み、マーカー・付箋・しおり・目次編集・検索・文字認識・翻訳ができる。
利用者は薬学生（WindowsのゲーミングPC と iPad Air 第5世代、iPhoneを使用。Macなし）。教科書・講義資料・スキャンしたプリントを読む用途。

最初の版は claude.ai のアーティファクト（1ファイルのHTML）として作った。`reference/index.html` がその完成版で、**仕様の正解はこの動作**。
このリポジトリでは、それを claude.ai に依存しない、ちゃんとしたアプリとして作り直す。

## 今の実装（2026-12 時点）

利用者と相談して **PWA** に決定。AI機能（翻訳・AI文字認識）は後回しで、今は入っていない（入れるなら「設定で自分の Anthropic API キーを入れたときだけ有効」の案）。

- Vite 8 + TypeScript（UIフレームワークなし、素のDOM）。pdfjs-dist v6（`TextLayer` クラス）、tesseract.js v7、vite-plugin-pwa。
- `src/core/`：`pdf.ts`（読込・文字）、`layout.ts`（見開きの計算。単体テストあり）、`book.ts`（描画・めくり・ページ送り）、`text.ts`（OCRの整形）
- `src/features/`：`annotations.ts`（マーカー・付箋・ページ上の操作）、`bookmarks.ts`、`toc.ts`、`memo.ts`（一覧と Markdown）、`find.ts`、`panel.ts`（文字パネル）、`ocr.ts`、`shelf.ts`（本棚・開く）、`backup.ts`（JSON）、`guide.ts`（使い方ブック）、`viewMenu.ts`
- `src/store/`：`db.ts`（IndexedDB。形は reference と同じ）、`save.ts`（0.5秒まとめて保存・閉じるときすぐ保存・`storage.persist`）
- `scripts/copy-assets.mjs`：pdf.js の CMap/フォント/wasm と tesseract の worker/コア/辞書（jpn・eng の best_int）を `public/` にコピー（dev/build の前に自動実行。git には入れない）
- Service Worker がアプリ本体・pdf.js・文字認識の辞書を先に保存するので、初回からオフラインで文字認識できる
- reference から増えたもの：バックアップ（JSON）、「範囲」ボタン（iPad 用。Shift の代わり。R キー）、インストールボタン、PDFのダブルクリックで開く（`file_handlers`）、Markdown を保存ダイアログで書き出し
- 2回目の更新で増えたもの：
  - **めくり**：StPageFlip（MIT）を `src/vendor/page-flip.js` に取り込み（アニメのループが止まらない・CSS を勝手に差し込む、の2点を直してある）。めくる間だけ今と次の見開きで小さな本を作ってめくらせ、終わったら普段の表示に戻す（`core/book.ts` の `curl()`）。1ページ表示ではめくる紙が canvas のコピーになり白紙になるので、描き写している。
  - **白紙ページ**：`view.blanks`（そのページの前に白紙）。並び `S.seq`（正=ページ、負=白紙）と位置 `S.spreadPos` で見開きを組む（`core/layout.ts` の `buildSeq`）。
  - **付箋**：中身をページに表示（長さで大きさが決まる）、ドラッグで移動。表示の設定で小さく戻せる（`G.notesCompact`）。
  - **消しゴム**（E キー）：なぞったマーカー・付箋を消して、まとめて元に戻せる。
  - **拡大**（`features/zoom.ts`）：下のボタン、Ctrl+ホイール/トラックパッドのピンチ、2本指のピンチ、拡大中はドラッグで移動。**虫眼鏡**（L キー、`features/loupe.ts`）。
  - **高精度の文字認識**：NDLOCR-Lite（国立国会図書館、CC BY 4.0）を `src/ocr/ndl/` に移植（もとは NDLOCR-Lite Web、CC BY 4.0。詳しくは `src/ocr/ndl/NOTICE.md`）。onnxruntime-web（WASM・1スレッド）の Worker で動かし、モデルは本家 GitHub の 2.0.0 タグから取って SHA-256 を照合し Cache Storage に保存。タブレットは軽い構成（レイアウト＋100文字用）。縦書きの行は `OcrWord` の7番目を 1 にして縦の文字レイヤーにする。tesseract は「標準」として残した（英語向け）。`scripts/ocr-bench.mjs` で精度を測れる。
- 3回目の更新で増えたもの：
  - **英語の本**：文字認識に「自動（最初のページで英語か日本語かを見分けて、本ごとに `view.ocr` に覚える）」「英語の本（tesseract の英語だけの辞書。日本語が混ざらない）」を追加。スマホで撮ったスキャンの端のゴミを落とす（`core/binarize.ts` の `isJunk`）。二値化（Sauvola）も試したが、差し引きで良くならなかったので使っていない。
  - **辞書**：英単語をダブルクリック（iPad は長押し）すると、英和辞書 EJDict-hand（CC0、`public/dict/ejdict/`、オフライン）の意味・発音（speechSynthesis）・Weblio/英辞郎/Google へのリンクが出る（`features/dict.ts` `lookup.ts`、原形の推測は `core/lemma.ts`）。
  - **翻訳**：選んだ文・ページ全体を訳す（`features/translate.ts`）。Google 翻訳（ネット）→ ブラウザ内蔵の Translator API（オフライン）→ MyMemory の順。
  - **めくれなくなる不具合**：選択肢（select）やスライダーにフォーカスが残ると、← → がそちらに取られ（値も変わっていた）、めくれなかった。`main.ts` のキー処理で直した。虫眼鏡が端の「次へ」ボタンのクリックを止めていたのも直した。
  - **見た目**：アイコンは Lucide（ISC、`ui/icons.ts`）、ポップアップとツールチップの位置は Floating UI（MIT、`ui/tip.ts` `ui/pop.ts`）。ページ一覧（サイドバーの「ページ」）、スライダーの見本、本棚の表紙（`features/thumbs.ts`）。
- テスト：`npm test`（Vitest）、`npm run test:e2e`（Playwright。本番ビルドを preview で配信して確認。オフラインOCRも確認）。テスト用PDFは `npm run fixtures`（Python 不要）
- 配信：`.github/workflows/deploy.yml`（main に push → テスト → GitHub Pages。`BASE_PATH` でサブパス対応）

## 作り直しの方針（着手前に利用者に確認すること）

- **第一候補：PWA**（Vite + TypeScript、GitHub Pages などで配信、インストール可能、オフライン動作）
  - 理由：Windows の Chrome/Edge でも iPad の Safari でも同じものが使える。利用者の他のアプリもWebアプリ＋GitHubリポジトリで作っている。
- **代替：Electron**（Windows 専用のデスクトップソフト）
  - 理由：PCのフォルダにメモを直接保存したい、ファイルをダブルクリックで開きたい、などが重要ならこちら。iPadでは使えない。
- どちらでも、PDFの表示は pdf.js、文字認識は tesseract.js（端末内・無料・オフライン）を使う。
- 機能は reference と同等以上。見た目（緑のデスク・紙・赤いしおり紐）も引き継ぐ。
- UIの文言は日本語。

## 機能一覧（すべて reference に実装済み）

### 読む
- PDFを開く：ボタン／画面へのドロップ。開いたPDFは本棚に保存し、次回は本棚から開ける。
- ページめくりのアニメーション：3Dで紙がめくれる（`flip()`）。設定でオフにできる。`prefers-reduced-motion` ではオフ。
- ページ送り：←→キー、Space/PageUp/PageDown、Home/End、画面の左右の端のクリック、横スワイプ（選択ツールのとき、拡大していないとき）、下のスライダー。
- ページジャンプ：下の数字欄に番号を入れてEnter（全角数字もOK）。
- 並べ方：自動（横長の画面なら見開き）／1ページ／見開き。表紙（1ページ目）を単独で表示する設定。
- 綴じ方向：左綴じ（横書き）／右綴じ（縦書き・マンガ）。右綴じではキーと端のクリックの向きも逆になる。
- 背景：白／セピア／夜（夜はページの canvas に `invert(.9) hue-rotate(180deg)`）。
- 拡大：100〜300%（拡大中は画面内でスクロール）。
- 前回読んでいたページから再開する。

### 書き込む
- 選択ツール：文字を選ぶと「マーカー（色）／コピー／翻訳」のメニュー。引いたマーカーをクリックすると「色変え／コピー／翻訳／消す」。
- マーカーツール：文字をなぞるとその行に線が引かれる。文字のないページ、または Shift を押しながらのドラッグでは四角く囲む。色は5色。
- 付箋ツール：ページをクリックして付箋を貼り、メモを書く。色は5色。空のまま閉じた新しい付箋は消す。
- しおり：ボタンまたはBキーで挟む。名前（メモ）と色（5色）を付けられる。ページ上の紐をクリックして編集・外す。
- 消したときは「元に戻す」を出す。
- 書き込みは自動保存。

### 探す・まとめる
- 目次：PDFの目次（outline）を表示。自分で編集できる（追加／見出し名とページ番号の書き換え／階層 ‹ ›／順番 ↑↓／削除）。PDFの元の目次に戻せる。今読んでいる章を太字にする。
- メモ一覧：しおり・マーカー・付箋をページ順に並べる。押すとそのページへ移動し、マーカーは点滅する。
- 書き出し：しおり・目次・マーカー・付箋をMarkdownで書き出す。
- 検索：Ctrl+Fで本全体を検索。結果は前後の文脈つき。ページ上で一致した文字を強調表示する。文字認識の結果も検索対象にする。

### 文字・翻訳パネル
- 表示中のページの文字を全部表示し、コピーできる（見開きのときは p.N のチップで切り替え）。
- 端末内の文字認識（tesseract.js、jpn+eng）：画像だけのページを読み取り、**単語の位置から透明な文字レイヤーを作る**ので、スキャンしたページでも文字の選択・コピー・マーカー・検索ができる。「文字のないページをまとめて認識」もある（進み具合の表示と中止ボタンつき）。
- AI文字認識・翻訳：reference では claude.ai の `sample` 機能（Claude）を使っていた。作り直しでは下の「claude.ai専用の部分」を参照。翻訳は「自動（日⇄英）／日本語へ／英語へ」。専門用語には原語をカッコで添える。

### その他
- 使い方ブック：画像だけでできた6ページのPDFをその場で生成して開く（`jpegPdf()`、文字認識のお試し用）。
- 保存場所の表示、保存中や保存済みの状態表示。

## データモデル

本は pdf.js の `pdf.fingerprints[0]`（`fp`）で識別する。同じPDFなら別の端末やファイル名でも書き込みが一致する。

```ts
// 本ごとのメタ
type BookMeta = {
  name: string; pages: number; last: number;           // 最後に読んだページ
  bookmarks: { p: number; t: number; c: string; n: string }[]; // ページ・作成時刻・色・名前
  toc: { id: string; t: string; p: number; lv: number }[] | null; // null = PDFの元の目次を使う
  view: { mode: 'auto'|'single'|'spread'; cover: boolean; rtl: boolean };
  updated: number;
};
// ページごとの書き込み
type PageAnn = {
  p: number;
  marks: { id: string; r: [x:number,y:number,w:number,h:number][]; c: string; t: string }[]; // 座標はページに対する0〜1の割合。t = 選んだ文字
  notes: { id: string; x: number; y: number; c: string; t: string }[];
  ocr: string;                                   // 文字認識したテキスト
  w: [x:number,y:number,w:number,h:number,text:string,lineEnd?:1][]; // 端末OCRの単語と位置（0〜1）
};
```

reference での保存先：IndexedDB `pdf-book-reader`（`books` ストアに PDF の Blob と本棚の情報、`kv` ストアに `m:<fp>` と `p:<fp>:<page>`）。claude.ai 上ではさらにクラウド（`db`）にも保存していた。
全体の設定（背景・アニメ・拡大・色）は localStorage の `hbr-g`。

## claude.ai専用の部分と置き換え方

reference は `window.claude.use(...)` で claude.ai の機能を使っている。claude.ai の外では動かないので置き換える。

| reference | 用途 | 作り直しでの案 |
|---|---|---|
| `db` と `user` | 書き込みをアカウントに保存し、端末間で同期 | IndexedDB だけに保存する。端末間の移行は「バックアップを書き出す／読み込む（JSON）」で行う。同期が欲しくなったら後で検討（Google Drive など） |
| `sample`（画像あり） | AI文字認識・翻訳 | 選択式にする。(a) 設定で利用者が自分の Anthropic API キーを入れたときだけ有効にする（キーは端末内に保存。個人利用前提。モデル名は docs.claude.com で最新を確認）。(b) まずはAI機能なしで出す。どちらにするか利用者に確認 |
| `downloads` | Markdownの書き出し | 普通の `<a download>`。Electron ならダイアログで保存 |
| `desktop` | PCアプリとしてインストール | PWA の manifest と Service Worker。Electron ならそのままアプリ |
| `pdf.worker.min.js` を script タグで読み、メインスレッドで動かす | アーティファクトの制限への回避策 | 普通に Web Worker で動かす（Vite なら `pdfjs-dist/build/pdf.worker.min.mjs?url`） |
| 言語データを base64 の .txt にし、Worker の fetch を差し替えて渡す | 配信できる拡張子の制限への回避策 | `public/tess/lang/jpn.traineddata.gz` などを普通に置き、`langPath` と `gzip: true` を使う。Service Worker でキャッシュしてオフライン対応 |

## 作るときの注意（reference で分かったこと）

- **pdf.js のバージョン**：reference は 3.11.174（`pdfjsLib.renderTextLayer`）。v4 以降は `TextLayer` クラスなどAPIが変わっているので、上げるなら書き直す。文字レイヤーには CSS変数 `--scale-factor` と `.textLayer` のCSS（reference の `<style>` 参照）が必要。
- **ページめくり**（`flip()`）：めくれる紙（leaf）は表（front）と裏（back）の面を持つ。見開きで進むとき、めくれ始める側を S、反対側を O とする。左綴じで進む/戻るなら S は R/L、右綴じなら逆。前の S のページを表に、新しい O のページを裏に置き、新しい S のページを下に置いてから、`rotateY` で180°回す。1ページ表示では裏を白紙にする。めくっている間は次の操作を待たせる（`turning`、`queued`）。
- **見開きの組み方**（`spreadOf`、`sideOf`）：表紙単独なら偶数ページが左（左綴じ）。表紙単独でなければ奇数ページが左。右綴じなら左右を入れ替える。
- **マーカーの範囲**（`selInfo`）：`Range.getClientRects()` をページに対する割合に変換し、同じ行で隣り合う四角を1つにまとめる。
- **端末OCR**：
  - tesseract.js v6 では、言語を `{code, data}` の形で渡すと初期化で壊れる（`initialize` が `l.data` を言語名として使ってしまう）。普通に `langPath` から読ませること。
  - 日本語の結果は文字の間に空白が入るので取り除く（`cleanJa`）。
  - 文字レイヤーは単語ごとの span に `transform: scaleX()` をかけて幅を合わせる（`drawOcr`。幅は `measureText` で測る）。
  - ページは長辺2000pxで描画して認識に回す。
- **`canvas.toBlob` が数秒かかることがあった**ので、reference は `toDataURL` から同期的に Blob を作っている（`toBlobSync`）。作り直しでも重いと感じたら同じ方法にする。
- **ページ要素のキャッシュ**（`getEl` と `elCache`）：描画済みのページを最大16枚まで使い回す。サイズが変わったら全部捨てて作り直す（`ResizeObserver` から `buildBook`）。
- **保存**：同じページへの書き込みは0.5秒まとめてから保存する。画面を閉じるとき（`visibilitychange`、`pagehide`）は待たずにすぐ保存する。
- iPad では Shift キーの範囲マーカーが使えない。代わりのUI（範囲モードのボタンなど）を検討する。

## これからの改善候補（利用者と相談）

- 縦書きの文字認識（tesseract の `jpn_vert`）
- ページの一覧表示（サムネイル）
- iPad のタッチ操作の最適化（ピンチで拡大、Apple Pencil で手書きマーカー）
- 大きなPDF（数百ページ）での速度
- パスワード付きPDF
- 端末間の同期

## テスト

- `reference/make_test_pdf.py`（reportlab）で、文字と目次がある12ページのテスト用PDFを作れる。
- reference は Playwright（Chromium）で次の流れを確認済み：開く、めくる、見開き、右綴じ、ジャンプ、マーカー（文字・範囲）、付箋、しおり、検索、目次の編集、文字認識、書き出し、再読み込み後も書き込みが残ること。
- 作り直しでも同じ流れを Playwright の自動テストにしておく。
