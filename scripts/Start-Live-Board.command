#!/bin/sh
set -eu

entry_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
app_dir=$entry_dir
if [ ! -f "$app_dir/live-board/server.mjs" ]; then
    if [ -f "$entry_dir/ICPC 滚榜.app/Contents/app/live-board/server.mjs" ]; then
        app_dir="$entry_dir/ICPC 滚榜.app/Contents/app"
    elif [ -f "$entry_dir/../live-board/server.mjs" ]; then
        app_dir="$entry_dir/.."
    else
        printf '%s\n' '请完整解压运行包，并将启动入口保留在包内。' >&2
        exit 1
    fi
fi

# Finder-launched terminals may omit the paths used by Homebrew installations.
if [ "$(uname -s)" = Darwin ]; then
    export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
fi
if ! command -v node >/dev/null 2>&1 ||
   ! node -e 'if (Number(process.versions.node.split(".")[0]) < 22) process.exit(1)' >/dev/null 2>&1; then
    printf '%s\n' '请安装 Node.js 22 或更高版本，并确认 node 已加入 PATH。' >&2
    exit 1
fi

cd "$app_dir"
exec node live-board/server.mjs --open "$@"
