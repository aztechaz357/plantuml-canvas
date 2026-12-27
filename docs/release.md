# 公開のしかた

VS Code の拡張機能を配る手順。公開はリポジトリの持ち主が行う。

**まだ Marketplace に出していない。** 公開の準備はできている。出すまでは、配布ファイル（`.vsix`）を渡して入れてもらう。

## 版の番号

- `packages/vscode-extension/package.json` に `major.minor.patch` の形で書く。0.x の間は、機能を足したら minor、直しただけなら patch を上げる。
- 中身を変えたら、必ず番号を上げる。一度公開した版は差し替えられない。間違いを直すだけのときも、番号を上げる。
- 変更点は `packages/vscode-extension/CHANGELOG.md` に書く。今の版の変更点がなければ、検査が失敗する。

## はじめて公開する前に 1 度だけ

[Marketplace の管理画面](https://marketplace.visualstudio.com/manage)に入り、発行者 `aztechaz357` の **Trusted Publishing** に、下の値で登録する。このリポジトリの GitHub Actions が、鍵なしで公開できるようになる。

| 欄               | 値                                   |
| ---------------- | ------------------------------------ |
| Policy name      | 好きな名前（`plantuml-canvas` など） |
| Repository owner | `aztechaz357`                        |
| Repository       | `plantuml-canvas`                    |
| Workflow         | `release.yml`                        |
| Environment      | 空のまま                             |

## 公開するたびに

1. 版の番号を上げ、変更履歴を書いた PR をマージする。
2. 最新の `main` で配布ファイルを作り、自分の VS Code に入れて試す。

```powershell
just package
```

```powershell
code --install-extension plantuml-canvas.vsix
```

3. `main` のコミットに、`v` と版の番号を付けたタグを付けて push する。**これで公開される。**

```powershell
git tag v0.15.1 origin/main
```

```powershell
git push origin v0.15.1
```

4. [GitHub Actions の Release](https://github.com/aztechaz357/plantuml-canvas/actions/workflows/release.yml) が、テストを通してから Marketplace に公開し、GitHub Releases にも残す。
5. Marketplace の確認が終わったら、VS Code から入れて動くことを確かめる。

Marketplace を通さずに渡すときは、`plantuml-canvas.vsix` を渡す。CI の各実行の Artifacts（`plantuml-canvas-vsix`）にも、同じものがある。

画面が変わったときは、`just images` で画像と使い方の GIF を作り直す。GIF には [ffmpeg](https://ffmpeg.org/) が要る。VS Code が実際に開いて動くので、終わるまでマウスとキーボードに触らない。

## 途中で止まったとき

- タグと版の番号が違う、変更履歴にその版がない、`main` にないコミット、テストの失敗のどれかなら、何も公開されない。PR で直し、新しいコミットにタグを付け直す。
- 公開の仕組み（`release.yml`）の誤りで失敗したときも、同じように直してタグを付け直す。処理をやり直すだけでは、タグの付いた古いコミットの `release.yml` が使われる。

```powershell
git push origin :refs/tags/v0.15.1
```

```powershell
git tag -f v0.15.1 origin/main
```

```powershell
git push origin v0.15.1
```

- 公開の処理だけが失敗したときは、登録を直し、GitHub Actions で失敗した処理をやり直す。公開済みの版は飛ばす。
- GitHub Actions を使わずに公開するときは、管理画面から `plantuml-canvas.vsix` をアップロードする。

## Marketplace に登録する条件

次の 5 種類の図に対応できたら登録する。進み具合は [#34](https://github.com/aztechaz357/plantuml-canvas/issues/34) にまとめる。

| 図               | 状態     |
| ---------------- | -------- |
| クラス図         | 対応済み |
| シーケンス図     | 対応済み |
| アクティビティ図 | 対応済み |
| 状態遷移図       | 対応済み |
| コンポーネント図 | 対応済み |

「対応」は、図を表示し、図からも編集でき、操作に関係のない本文が変わらないことをいう。
