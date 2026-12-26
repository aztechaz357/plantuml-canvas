# plantuml-canvas

PlantUML のクラス図を、テキストと図の両方から編集する VS Code 拡張機能（開発中）。

今あるのは、本文の解析と書き換えを受け持つ `packages/core` だけです。図の画面（`packages/webview`）と拡張機能の本体（`packages/vscode-extension`）は、これから作ります。

## 仕組み

- 正とするデータは PlantUML の本文です。図は本文から毎回作ります。
- 図での操作は、`planEdit(source, operation)` が本文の該当箇所だけの書き換えにします。書き換えた本文を読み直し、操作したところ以外が変わるときは、理由を返して断ります。
- 図にしない行（`skinparam`、`!include`、コメント、メモなど）は、そのまま残ります。
- 動かしたノードの位置は、ファイルの末尾に `' @canvas-pos <名前> <x> <y>` と書きます。

## 開発

Node.js 24 と [just](https://github.com/casey/just) が必要です。pnpm は、Node.js に付属の corepack から使います。

```sh
just install  # 依存を入れる
just all      # 整形・静的解析、型検査、テスト（CI と同じ）
just fix      # 整形と、自動で直せる指摘の修正
```

### 進め方

1. Issue を立てます。1 Issue = 1 つの検証可能な変更とします。
2. 最新の `main` から feature ブランチ（`feat/…`・`fix/…`・`docs/…`・`chore/…`）を切ります。`main` や、別の作業で使っているブランチには直接書きません。並行して作業するときは、`git worktree` で作業フォルダも分けます。
3. 失敗するテストを先に書き、実装します。
4. `just all` を通し、PR を作ります。本文に `Closes #番号` を書きます。
5. CI が通ったら、スカッシュでマージします。

コミットと PR の題は、`feat: …`・`fix: …`・`docs: …`・`test: …`・`chore: …` の形にします。
