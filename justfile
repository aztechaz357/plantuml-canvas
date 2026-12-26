set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

# 手元と CI の共通の入口。互いに依存しないので、同時に動かす
[parallel]
all: check typecheck test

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
