set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

# 手元と CI の共通の入口。互いに依存しないので、同時に動かす（VS Code のテストは重いので e2e-vscode に分ける）
[parallel]
all: check typecheck test build e2e trace-check

# 依存を入れる
install:
    corepack pnpm install

# 整形と静的解析
check:
    corepack pnpm run check

# 整形と、自動で直せる指摘の修正
fix:
    corepack pnpm run fix

typecheck:
    corepack pnpm run typecheck

test:
    corepack pnpm run test

build:
    corepack pnpm run build

# 図の画面を、本文を持つ側のモックにつないでブラウザで試す（入っている Chrome を使う）
e2e:
    corepack pnpm run e2e

# VS Code に入れる配布ファイル（canvext-for-plantuml.vsix）
package:
    corepack pnpm run package

# 配布ファイルを作り、本物の VS Code で、拡張機能のテスト（はじめの 1 回だけ、テスト用の VS Code を取得する）
e2e-vscode:
    corepack pnpm run e2e:vscode

# README の画像と GIF を、今の画面から作り直す（ffmpeg が要る。終わるまでマウスとキーボードに触らない）
images:
    corepack pnpm run images

# 要求仕様書・仕様書・テスト仕様書・トレーサビリティマトリクスを作る
trace:
    corepack pnpm run trace

# つながりの抜けと、生成した文書が古くないかを調べる
trace-check:
    corepack pnpm run trace --check

# 文書・カバレッジ・ブラウザ版を 1 つのサイトにまとめる（dist-site/index.html）
site:
    corepack pnpm run site

# 図の画面を、モックにつないで開く
dev:
    corepack pnpm run dev
