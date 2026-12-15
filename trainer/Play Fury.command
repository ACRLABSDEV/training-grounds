#!/bin/sh
set -eu
unset CDPATH
PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
export PATH
cd -P "$(/usr/bin/dirname "$0")"
case "$#:$*" in
    0:|1:--prepare-only) ;;
    *) printf '%s\n' 'Open Play Fury.command with no arguments.' >&2; exit 2 ;;
esac
exec python3 -IB gauntlet/tools/publish_preview.py open "$@"
