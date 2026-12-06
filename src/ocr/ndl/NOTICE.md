# このフォルダについて（クレジット）

高精度の文字認識（日本語）は、国立国会図書館の **NDLOCR-Lite** を使っています。

- **NDLOCR-Lite**（国立国会図書館 NDL Lab）— https://github.com/ndl-lab/ndlocr-lite
  モデル（DEIMv2・PARSeq）と文字リスト（`charset.json` は `src/config/NDLmoji.yaml` の `charset_train` を JSON にしたもの）は v2.0.0 のもの。CC BY 4.0。
  モデルはアプリには含めず、使うときに本家リポジトリの 2.0.0 タグから取得し、本家公表の SHA-256 と照合してから端末に保存します。
- **NDLOCR-Lite Web**（Yuta Hashimoto）— https://github.com/yuta1984/ndlocrlite-web 、CC BY 4.0
  ブラウザ用に移植された前処理・後処理（`image-ops.ts` `parseq-decode.ts` `layout-detector.ts` `text-recognizer.ts` `recognizer-config.ts` `cascade.ts` `reading-order.ts` `assemble.ts` `model-files.ts` `types.ts`）を使っています。
  このアプリ用に変えたところ：import の場所、文字リストを YAML ではなく JSON から読むこと、`onnx-config.ts`・`models.ts`・`ndl.worker.ts`・`client.ts` は新しく書いたもの（1つの Worker で完結、モデルは Cache Storage に保存）。

ライセンス：https://creativecommons.org/licenses/by/4.0/deed.ja
