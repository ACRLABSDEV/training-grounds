#!/bin/sh
set -e
cd "$(dirname "$0")"
if [ -f engine-wasm/src/lib.rs ]; then
  ./engine-wasm/build.sh
  mkdir -p app/public/engine
  cp engine-wasm/pkg/forever_trainer_engine.js engine-wasm/pkg/forever_trainer_engine_bg.wasm app/public/engine/
fi
if [ -f art/out/manifest.json ]; then
  mkdir -p app/public/assets
  cp art/out/*.glb art/out/manifest.json app/public/assets/
fi
if [ -f profile/profile.json ]; then
  mkdir -p app/public/profile
  cp profile/profile.json app/public/profile/profile.json
fi
ls -la app/public/engine app/public/assets app/public/profile 2>/dev/null
