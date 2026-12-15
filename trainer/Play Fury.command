#!/bin/sh
set -eu
unset CDPATH
login_path=$PATH
PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
export PATH
cd -P "$(/usr/bin/dirname "$0")"
case "$#:$*" in
    0:|1:--prepare-only) ;;
    *) printf '%s\n' 'Open Play Fury.command with no arguments.' >&2; exit 2 ;;
esac
if [ -f gauntlet/rounds/r5/release/preview-choice.json ]; then
    exec python3 -IB gauntlet/tools/publish_preview.py open "$@"
fi
PATH=$login_path:$PATH
cd app
pnpm install --frozen-lockfile
pnpm build
[ "$#" -eq 0 ] || exit 0
exec pnpm run app
