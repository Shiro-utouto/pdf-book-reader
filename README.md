# PDFブックリーダー

**使ってみる → https://shiro-utouto.github.io/pdf-book-reader/**

勉強用の、本のようにめくれるPDFビューア。マーカー・付箋・しおり・目次の編集・検索・文字認識、英単語の辞書と翻訳ができます。
Windows の Chrome / Edge でも iPad の Safari でも使える PWA（インストールできるWebアプリ）で、PDFと書き込みはすべて端末の中に保存されます（サーバーには送りません）。翻訳以外はインターネットがなくても動きます。

試作版（claude.ai で作ったもの）は `reference/index.html` にあります。設計メモは `CLAUDE.md`。

## 使い始める

```
npm install
npm run dev
```

ブラウザで http://localhost:5173 を開きます。

| コマンド | すること |
|---|---|
| `npm run dev` | 開発用サーバー |
| `npm run build` | 本番用にビルド（`dist/`） |
| `npm run preview` | ビルドしたものを http://localhost:4173 で確認（オフライン動作もここで確かめられる） |
| `npm test` | 単体テスト（見開きの計算など） |
| `npm run test:e2e` | 画面を動かすテスト（初回は `npx playwright install chromium`） |
| `npm run fixtures` | テスト用の12ページのPDFを作る |
| `node scripts/make-icons.mjs` | `public/icons/icon.svg` から PNG アイコンを作り直す |
| `node scripts/ocr-bench.mjs` | 文字認識の精度を測る（`npm run dev` を起動した状態で。高精度のモデルは下の「テスト用のモデル」） |

### テスト用のモデル（高精度の文字認識）

高精度の文字認識（NDLOCR-Lite）のテストとベンチマークは、毎回ダウンロードしないよう `tests/fixtures/ndl-models/` のモデルを使います（git には入れません）。無ければそのテストは飛ばされます。

```
for f in deim-s-1024x1024-261124.onnx parseq-ndl-24x256-30-tiny-499epoch-261124.onnx parseq-ndl-24x384-50-tiny-278epoch-261124.onnx parseq-ndl-24x768-100-tiny-153epoch-261124.onnx; do curl -L -o tests/fixtures/ndl-models/$f https://raw.githubusercontent.com/ndl-lab/ndlocr-lite/2.0.0/src/model/$f; done
```

## 公開する（GitHub Pages）

1. GitHub に新しいリポジトリを作って push する（無料プランで Pages を使うなら公開リポジトリ。公開されるのはアプリのコードだけで、PDFと書き込みは各端末から出ません）
2. リポジトリの Settings → Pages → Source を「GitHub Actions」にする
3. `main` に push するたびに、テストしてから `https://<ユーザー名>.github.io/<リポジトリ名>/` に配信されます

## インストール

- **Windows（Chrome / Edge）**：本棚の「アプリとしてインストール」か、アドレスバーのインストールボタン。インストール後は PDF を右クリック →「プログラムから開く」でこのアプリを選べます。
- **iPad / iPhone（Safari）**：共有ボタン →「ホーム画面に追加」。ホーム画面から開くと、ブラウザが書き込みを消してしまうことがなくなります。

## 文字認識について

- **高精度**：国立国会図書館の [NDLOCR-Lite](https://github.com/ndl-lab/ndlocr-lite)（CC BY 4.0）を、[NDLOCR-Lite Web](https://github.com/yuta1984/ndlocrlite-web)（CC BY 4.0）の移植をもとに端末の中で動かします。日本語の印刷物・縦書き・古い本に強い。初回だけモデル（PC 約160MB、iPad・スマホは軽い構成で約85MB）をダウンロードし、以後はオフラインで使えます。
- **標準**：tesseract.js。英語のページ向け。辞書はアプリに入っているので最初からオフラインで使えます。

## 端末を移るとき

本棚の「バックアップ → 書き出す」で書き込み（しおり・マーカー・付箋・目次・文字認識の結果）を1つのファイルにし、別の端末で「読み込む」。そのあと同じPDFを開くと書き込みが出ます（PDFそのものは入っていないので、PDFは別に移してください）。
