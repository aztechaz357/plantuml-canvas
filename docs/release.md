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

## Marketplace に出すときに要ること

まだ用意していないものの一覧。出すと決めたら、Issue にして進める。

| 要ること     | 内容                                                                                                                                         |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 公開の許可   | `packages/vscode-extension/package.json` の `private` を外す                                                                                 |
| 変更履歴     | `packages/vscode-extension/CHANGELOG.md` を作り、版ごとの変更点を書く                                                                        |
| 公開の処理   | タグを push したら、テストを通してから公開する GitHub Actions（`release.yml`）を作る                                                         |
| 鍵なしの公開 | [Marketplace の管理画面](https://marketplace.visualstudio.com/manage)の **Trusted Publishing** に、このリポジトリと `release.yml` を登録する |

一度公開した版は差し替えられない。間違いを直すだけのときも、番号を上げる。
