# 公開のしかた

VS Code の拡張機能を配る手順。公開はリポジトリの持ち主が行う。

**今は Marketplace に出していない。** 配布ファイル（`.vsix`）を渡して入れてもらう。

## 版の番号

- `packages/vscode-extension/package.json` に `major.minor.patch` の形で書く。0.x の間は、機能を足したら minor、直しただけなら patch を上げる。
- 中身を変えたら、必ず番号を上げる。同じ番号のままだと、入れた人がどちらを使っているか分からない。

## 配布ファイルを作るたびに

1. 版の番号を上げた PR をマージする。
2. 最新の `main` で配布ファイルを作る。

```powershell
just package
```

3. 自分の VS Code に入れ、ウィンドウを読み込み直して試す。

```powershell
code --install-extension plantuml-canvas.vsix
```

4. `plantuml-canvas.vsix` を渡す。CI の各実行の Artifacts（`plantuml-canvas-vsix`）にも、同じものがある。

## Marketplace に登録する条件

次の 5 種類の図に対応できたら登録する。進み具合は [#34](https://github.com/aztechaz357/plantuml-canvas/issues/34) にまとめる。

| 図               | 状態                                                                               |
| ---------------- | ---------------------------------------------------------------------------------- |
| クラス図         | 対応済み                                                                           |
| シーケンス図     | 対応済み                                                                           |
| アクティビティ図 | 表示だけ（編集は [#54](https://github.com/aztechaz357/plantuml-canvas/issues/54)） |
| 状態遷移図       | 対応済み                                                                           |
| コンポーネント図 | 対応済み                                                                           |

「対応」は、図を表示し、図からも編集でき、操作に関係のない本文が変わらないことをいう。

登録するときに要ること:

| 要ること     | 内容                                                                                                                                                                          |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 公開の許可   | `packages/vscode-extension/package.json` の `private` を外す                                                                                                                  |
| 変更履歴     | `packages/vscode-extension/CHANGELOG.md` を作り、版ごとの変更点を書く                                                                                                         |
| 公開の処理   | タグを push したら、テストを通してから公開する GitHub Actions（`release.yml`）を作る                                                                                          |
| 鍵なしの公開 | [Marketplace の管理画面](https://marketplace.visualstudio.com/manage)の **Trusted Publishing** に、このリポジトリと `release.yml` を登録する。発行者 `aztechaz357` は登録済み |

一度公開した版は差し替えられない。間違いを直すだけのときも、番号を上げる。
