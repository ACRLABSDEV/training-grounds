#!/bin/sh
set -eu
cd "$(dirname "$0")/../../../.."
src=gauntlet/tools/barcapture/prefix
proof=gauntlet/rounds/r5/barcapture/prefix
mkdir -p "$proof"
case "${1:-}" in
    record) set -- "$src/Source.m" -o "$proof/record" ;;
    test) set -- "$src/Test.m" -o "$proof/test" ;;
    *) exit 2 ;;
esac
exec python3 "$PWD/gauntlet/tools/queue.py" build -- /Library/Developer/CommandLineTools/usr/bin/clang \
    -isysroot /Library/Developer/CommandLineTools/SDKs/MacOSX.sdk -mmacosx-version-min=26.0 \
    -fobjc-arc -Wall -Wextra -Werror -Wno-deprecated-declarations -O2 \
    -framework Foundation -framework AVFoundation -framework CoreGraphics -framework CoreMedia \
    -framework CoreVideo -framework AppKit -framework ScreenCaptureKit -framework Security "$src/Clip.m" "$@"
