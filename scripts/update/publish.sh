#!/bin/sh
# 週1回の自動更新：public/data の5つだけを Commit して、このプロジェクトの main に Push する。
#
#   sh scripts/update/publish.sh --check                  始める前の確認だけ（何も変えない）
#   sh scripts/update/publish.sh "Co-Authored-By: …"      確認して、Commit と Push
#
# このプロジェクトだけに書き込める専用の鍵（GitHub の Deploy key）を使う。鍵の中身は表示しない。
# おかしなところがあれば「中止」と出して終わる（終了コード1）。強制の Push はしない。
set -u
cd "$(dirname "$0")/../.." || exit 1

REPO=git@github.com:miinnnmie/tdr-goods-list.git
KEY="$HOME/.ssh/tdr-goods-list_deploy"
export GIT_SSH_COMMAND="ssh -i '$KEY' -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=yes -o UserKnownHostsFile='$HOME/.ssh/tdr-goods-list_known_hosts'"
export GIT_TERMINAL_PROMPT=0

stop() {
  echo "中止：$1"
  exit 1
}

[ -f "$KEY" ] || stop "専用の鍵がない"
[ "$(git branch --show-current)" = main ] || stop "main 以外のブランチが開いている"
changes=$(git status --porcelain --untracked-files=all) || stop "変更の一覧を読めない"
other=$(printf '%s\n' "$changes" | grep -v -E '^( M|M |MM) public/data/(goods|food|areas|hours|souvenirs)\.json$' | grep -v '^$')
[ -z "$other" ] || stop "商品データ以外の変更が残っている
$other"

git fetch --quiet "$REPO" main:refs/remotes/origin/main || stop "GitHub につながらない（鍵が無効になった可能性）"
git merge-base --is-ancestor origin/main HEAD || stop "GitHub のほうが新しい。先に GitHub Desktop で Pull origin が必要"
# 前の回に Push だけ失敗した Commit は続けて送ってよい。ほかのファイルを含むものは送らない
unpushed=$(git log --format= --name-only origin/main..HEAD | grep -v -E '^public/data/(goods|food|areas|hours|souvenirs)\.json$' | grep -v '^$')
[ -z "$unpushed" ] || stop "商品データ以外の、まだ Push していない Commit がある
$unpushed"

if [ "${1:-}" = --check ]; then
  echo "確認OK（残っている変更：$(printf '%s' "$changes" | grep -c .)件）"
  exit 0
fi
case "${1:-}" in "Co-Authored-By: "*) ;; *) stop "Co-Authored-By の行を渡してください" ;; esac

if [ -n "$changes" ]; then
  git commit --quiet -m "商品データを更新（$(date +%Y/%m/%d)）" -m "$1" -- public/data/goods.json public/data/food.json public/data/areas.json public/data/hours.json public/data/souvenirs.json || stop "Commit できない"
fi
git push --quiet "$REPO" main:main || stop "Push できない（Commit は残っている）"
git fetch --quiet "$REPO" main:refs/remotes/origin/main
echo "公開へ送りました：$(git log -1 --format='%h %s')"
