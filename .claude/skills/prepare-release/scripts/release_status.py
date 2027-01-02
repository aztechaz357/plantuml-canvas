"""前の版からの変更と、版の番号・変更履歴の足りないものを出す。

    python -I .github/skills/prepare-release/scripts/release_status.py [--base v0.30.0] [--head v0.31.0]

入力: Git の履歴とタグ、packages/vscode-extension/ の package.json と CHANGELOG (英語、日本語)。
      --head を省くと、HEAD までの履歴と、作業中のファイルを見る。
出力: 標準出力に、版、コミットの一覧、足りないもの。足りないものがあっても終了コードは 0。
失敗したとき: 理由を出して、終了コード 1 で止まる。書き換えは何もしない。
追加のライブラリは使わない (Python 3.9 以上の標準ライブラリだけ)。
"""
import argparse
import json
import pathlib
import re
import subprocess
import sys

EXT = "packages/vscode-extension/"
CHANGELOGS = (EXT + "CHANGELOG.md", EXT + "CHANGELOG.ja.md")
# 配布ファイルの中身になりうる場所と、その中で配布に入らないもの (テスト、ブラウザ版だけの部品、設定)
SHIPPED = re.compile(r"^(packages/(core|webview|vscode-extension)|patches)/")
NOT_SHIPPED = re.compile(
    r"/tests/|/testing/|\.test\.tsx?$|^packages/webview/src/mock/|/CHANGELOG(\.ja)?\.md$"
    r"|/(tsconfig|vitest\.config|playwright\.config)[^/]*$"
)
TAG = re.compile(r"^v(\d+)\.(\d+)\.(\d+)$")


def git(*args):
    done = subprocess.run(["git", "-c", "core.quotepath=false", *args], capture_output=True, encoding="utf-8")
    if done.returncode:
        sys.exit(f"git {' '.join(args)} が失敗した: {done.stderr.strip()}")
    return done.stdout


def number(version):
    m = TAG.match("v" + version)
    if not m:
        sys.exit(f"版の番号が major.minor.patch の形でない: {version}")
    return tuple(map(int, m.groups()))


def items(changelog, version):
    """その版の節にある、字下げのない項目の数。節がなければ None。"""
    m = re.search(rf"^## {re.escape(version)}[ \t]*\n(.*?)(?=^## |\Z)", changelog, re.M | re.S)
    return len(re.findall(r"^- \S", m.group(1), re.M)) if m else None


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--base", help="前の版のタグ (省くと、履歴にある最も新しい版)")
    parser.add_argument("--head", help="調べるコミット (省くと、HEAD と作業中のファイル)")
    args = parser.parse_args()
    root = pathlib.Path(git("rev-parse", "--show-toplevel").strip())
    head = args.head or "HEAD"

    def read(path):
        if args.head:
            return git("show", f"{head}:{path}")
        try:
            return (root / path).read_text(encoding="utf-8")
        except OSError as error:
            sys.exit(f"{path} を読めない: {error}")

    tags = [t for t in git("tag", "--merged", head).split() if TAG.match(t)]
    base = args.base or max(tags, key=lambda t: number(t[1:]), default=None)
    if not base:
        sys.exit("版のタグがない。git fetch --tags origin を実行する")
    if not TAG.match(base):
        sys.exit(f"--base は v1.2.3 の形のタグにする: {base}")
    try:
        version = json.loads(read(EXT + "package.json"))["version"]
    except (ValueError, KeyError) as error:
        sys.exit(f"{EXT}package.json から版を読めない: {error!r}")

    rows = []
    for commit in git("rev-list", "--reverse", f"{base}..{head}").split():
        files = git("diff-tree", "--root", "--no-commit-id", "--name-only", "-r", commit).splitlines()
        shipped = [f for f in files if SHIPPED.match(f) and not NOT_SHIPPED.search(f)]
        rows.append((git("log", "-1", "--format=%h %s", commit).strip(), shipped, any(f in CHANGELOGS for f in files)))

    print(f"前の版: {base}\n今の版: {version}\n\n## 前の版からのコミット {len(rows)} 件\n")
    unlisted = [r for r in rows if r[1] and not r[2]]
    for title, shipped, listed in rows:
        state = "変更履歴に触れている" if listed else "変更履歴に触れていない" if shipped else "配布に入らない"
        print(f"- [{state}] {title}")
    for title, shipped, _ in unlisted:
        print(f"\n差分を読む: {title}")
        print("\n".join(f"  {f}" for f in shipped))

    missing = []
    if number(version) < number(base[1:]):
        missing.append(f"版 {version} が、前の版 {base} より古い")
    elif number(version) == number(base[1:]):
        if any(r[1] or r[2] for r in rows):
            missing.append("版の番号が前の版と同じ。利用者に見える変化があれば上げる")
    counts = [items(read(path), version) for path in CHANGELOGS]
    for path, count in zip(CHANGELOGS, counts):
        if not count:
            missing.append(f"{path} に、{version} の{'節' if count is None else '項目'}がない")
    if all(counts) and counts[0] != counts[1]:
        missing.append(f"変更履歴の項目の数が違う: 英語 {counts[0]}、日本語 {counts[1]}")
    print("\n## 足りないもの\n")
    print("\n".join(f"- {m}" for m in missing) or "なし")


if __name__ == "__main__":
    main()
