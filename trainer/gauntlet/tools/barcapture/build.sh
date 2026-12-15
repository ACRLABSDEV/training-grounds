#!/bin/sh
set -eu
cd "$(dirname "$0")/../../.."
src=gauntlet/tools/barcapture
proof=gauntlet/rounds/r5/barcapture
mkdir -p "$proof"
case "${1:-}" in
    record) set -- "$src/Movie.m" "$src/Recorder.m" -framework CoreAudio -Wl,-sectcreate,__TEXT,__info_plist,"$src/Info.plist" -o "$proof/barcapture" ;;
    window-only) set -- "$src/WindowOnly.m" -o "$proof/window-only" ;;
    metadata) set -- "$src/Metadata.m" -o "$proof/metadata" ;;
    measure) set -- "$src/Measure.m" -framework ImageIO -o "$proof/measure" ;;
    test) set -- "$src/Movie.m" "$src/Test.m" -framework CoreAudio -o "$proof/test" ;;
    *) echo 'Specify record, window-only, metadata, measure or test to compile one local executable. Nothing runs.' >&2
       exit 2 ;;
esac
exec python3 "$PWD/gauntlet/tools/queue.py" build -- /Library/Developer/CommandLineTools/usr/bin/clang \
    -isysroot /Library/Developer/CommandLineTools/SDKs/MacOSX.sdk -mmacosx-version-min=26.0 \
    -fobjc-arc -Wall -Wextra -Werror -Wno-deprecated-declarations -O2 -I"$src" \
    -framework Foundation -framework AVFoundation -framework CoreGraphics -framework CoreMedia \
    -framework CoreVideo -framework AppKit -framework ScreenCaptureKit -framework Security "$@"
