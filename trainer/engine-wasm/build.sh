#!/bin/sh
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
export CARGO_TARGET_DIR="$(pwd)/../.target/wasm"
version=$(awk -F '"' '/^name = "wasm-bindgen"$/ {getline; print $2; exit}' Cargo.lock)
for dir in "$HOME/Library/Caches/.wasm-pack"/wasm-bindgen-* "$HOME/.cache/.wasm-pack"/wasm-bindgen-*; do
  if [ -x "$dir/wasm-bindgen" ] && [ "$("$dir/wasm-bindgen" --version)" = "wasm-bindgen $version" ]; then
    export PATH="$dir:$PATH"
    break
  fi
done
wasm-pack build --mode no-install --target web --release --out-dir "${TRAINER_PKG_DIR:-pkg}" --no-opt "$@"
