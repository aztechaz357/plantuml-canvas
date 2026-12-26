# plantuml-canvas

PlantUML のクラス図を、テキストと図の両方から編集する VS Code 拡張機能（開発中）。シーケンス図は表示できます。

| パッケージ                  | 役割                           | 状態       |
| --------------------------- | ------------------------------ | ---------- |
| `packages/core`             | 本文の解析、書き換え、自動配置 | できている |
| `packages/webview`          | 図の画面                       | できている |
| `packages/vscode-extension` | 拡張機能の本体                 | できている |

## 入れ方

配布ファイル（`plantuml-canvas.vsix`）を作り、VS Code に入れます。入れた後は、開いている VS Code のウィンドウを読み込み直します。

```sh
just package
code --install-extension plantuml-canvas.vsix
```

VS Code の拡張機能の画面の「…」から「VSIX からのインストール…」を選んでも入れられます。CI の各実行の Artifacts（`plantuml-canvas-vsix`）にも、同じものがあります。外すときは `code --uninstall-extension aztechaz357.plantuml-canvas` を実行します。

## 文書

[文書のサイト](https://aztechaz357.github.io/plantuml-canvas/)でも読めます。入れる前に、[ブラウザ版](https://aztechaz357.github.io/plantuml-canvas/app/)で操作を試せます（保存はできません）。

| 文書                                                                                         | 内容                                   |
| -------------------------------------------------------------------------------------------- | -------------------------------------- |
| [要求仕様書](spec/generated/requirements-spec.md)・[仕様書](spec/generated/specification.md) | 何のために、何ができるのか（USDM）     |
| [アーキテクチャ設計書](docs/design/architecture-design.md)                                   | 構造と、そう決めた理由                 |
| [テスト設計書](docs/design/test-design.md)・[テスト仕様書](spec/generated/test-spec.md)      | どこで何をどう確かめるか、テストの一覧 |
| [トレーサビリティマトリクス](spec/generated/traceability-matrix.md)                          | 要求・仕様・実装・テストのつながり     |
| [公開のしかた](docs/release.md)                                                              | 配布ファイルを作り、配る手順           |
| [main の保護と鍵の管理](docs/branch-protection.md)・[用語集](GLOSSARY.md)                    | 守る設定と、用語の意味                 |

これからの作業は[ロードマップ](https://github.com/users/aztechaz357/projects/14)にあります。

## 使い方

PlantUML のファイル（`.puml`・`.plantuml`・`.pu`・`.iuml`・`.wsd`）を開くと、右に図も開きます。コードと図のどちらを変えても、もう片方に反映されます。

図を閉じた後は、エディタ右上の「図エディタを横に開く」で開き直せます。自動で開きたくないときは、設定の `plantumlCanvas.openAutomatically` をオフにします。図にできないファイルと、過去の版など書き換えられないファイルでは、自動では開きません。

- クラスを足す・つなぐ線を選ぶ操作は、図の上の欄にあります。クラス・線・package を選ぶと、使える操作の欄が近くに出ます。
- 名前・メンバー・線のラベルは、ダブルクリックで変えます。クラスを選んで F2 でも変えられます。
- クラスの名前を変えるか、クラスを消すと、そのクラスを指すメモ（`note`）と `hide` の行も一緒に直ります。メモは、まだ図には出ません。
- 線は、クラスの縁のつまみからドラッグしてつなぎます。関連・依存・継承・実装・集約・コンポジションから選べ、集約とコンポジションでは、引き始めたクラスにひし形が付きます。
- Ctrl+Z・Ctrl+Y・Ctrl+S は、図の側でもファイルに効きます。

シーケンス図は、参加者・メッセージ・活性・`alt` などの枠・メモ・`ref`・`box`・`autonumber`・区切りを表示します。図からは、まだ変えられません。本文で付けた色は図に出しません。`newpage` など図に出していない行は、行番号を図の下に出します。

対象はクラス図とシーケンス図です。ほかの図は表示せず、理由を出します。PlantUML は、`A --> B` のような線だけの本文をシーケンス図とみなすので、クラス図では `class` の宣言を 1 つ以上書いてください。

## 仕組み

- VS Code の文書（`TextDocument`）が、ただ 1 つの本文です。未保存の印・保存・元に戻す履歴は VS Code が持ちます。
- 正とするデータは PlantUML の本文です。図は本文から毎回作ります。
- 図での操作は、`planEdit(source, operation)` が本文の該当箇所だけの書き換えにします。書き換えた本文を読み直し、操作したところ以外が変わるときは、理由を返して断ります。
- 図にしない行（`skinparam`、`!include`、コメント、メモなど）は、そのまま残ります。
- 図の画面は本文の写しを持ち、書き換える前の本文を付けて送ります。今の本文と違えば断られ、本文が優先されます。自分の書き換えの通知では何もしないので、ループしません。
- 動かしたノードの位置は、ファイルの末尾に `' @canvas-pos <名前> <x> <y>` と書きます。

## 開発

Node.js 24 と [just](https://github.com/casey/just) が必要です。pnpm は、Node.js に付属の corepack から使います。

```sh
just install    # 依存を入れる
just dev        # 図の画面を、モックにつないでブラウザで開く
just all        # 整形・静的解析、型検査、テスト、ビルド、ブラウザのテスト（CI と同じ）
just package    # VS Code に入れる配布ファイルを作る
just e2e-vscode # 配布ファイルを作り、本物の VS Code でのテスト（CI でも動く）
just trace      # 仕様とコードの印から、要求仕様書などを作り直す
just site       # 文書・カバレッジ・ブラウザ版を dist-site にまとめる
just fix        # 整形と、自動で直せる指摘の修正
```

### VS Code で動かして確かめる

1. `just install` を 1 度実行し、このフォルダを VS Code で開きます。
2. F5（「拡張機能を動かす」）を押します。ビルドが終わると、`examples/order.puml` を開いた別のウィンドウ（Extension Development Host）が出ます。
3. 右に図も開くので、次を確かめます。

| 操作                                       | こうなる                                                 |
| ------------------------------------------ | -------------------------------------------------------- |
| コードに `class Item` の行を足す           | 図に Item が出る                                         |
| 図で User をダブルクリックし、名前を変える | 宣言と、関係線の行の名前が変わる                         |
| 図でクラスをドラッグする                   | ファイルの末尾に `' @canvas-pos` の行が付く              |
| 図で Ctrl+Z、Ctrl+Y                        | コードも一緒に戻り、進む                                 |
| 最後の `}` を消す                          | 図が薄くなって操作が止まり、理由が出る。`}` を戻すと直る |
| 図で Ctrl+S                                | 保存される。`skinparam` やコメントの行は元のまま         |

拡張機能を直したら、F5 のウィンドウを閉じて、もう一度 F5 を押します。

同じことを自動で確かめるのが `just e2e-vscode` です。はじめの 1 回だけ、テスト用の VS Code を `packages/vscode-extension/.vscode-test` に取得します。

### 進め方

1. Issue を立て、[ロードマップ](https://github.com/users/aztechaz357/projects/14)に載せます。1 Issue = 1 つの検証可能な変更とします。順番の数字が小さいものから進めます。
2. 最新の `main` から feature ブランチ（`feat/…`・`fix/…`・`docs/…`・`chore/…`）を切ります。`main` や、別の作業で使っているブランチには直接書きません。並行して作業するときは、`git worktree` で作業フォルダも分けます。
3. 仕様が変わるなら、先に `spec/usdm/*.yaml` を直します。失敗するテストを先に書き、実装します。テストには `// @verifies SPEC-…`、実装には `// @trace SPEC-…` の印を付け、`just trace` で文書を作り直します。
4. `just all` を通し（拡張機能に関わる変更なら `just e2e-vscode` も）、PR を作ります。本文に `Closes #番号` を書きます。
5. CI が通ったら、スカッシュでマージします。

コミットと PR の題は、`feat: …`・`fix: …`・`docs: …`・`test: …`・`chore: …` の形にします。
