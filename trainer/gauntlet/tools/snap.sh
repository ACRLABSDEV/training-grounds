#!/bin/zsh
set -e
trainer=/Users/quanta/forever/trainer
name=$1
out=$trainer/gauntlet/rounds/r3/$name
mkdir -p $out/shots $out/video
cd $trainer
find art/out -maxdepth 1 -type f \( -name '*.glb' -o -name '*.hdr' -o -name '*.exr' -o -name '*.png' -o -name '*.jpg' -o -name '*.ktx2' -o -name '*.bin' \) -newer app/public/assets/manifest.json -exec cp {} app/public/assets/ \;
python3 -I - <<'PY'
import json, glob
t = "app/public/assets/manifest.json"
m = json.load(open(t))
for f in sorted(glob.glob("art/out/manifest.d/*.json")):
    m["assets"].update(json.load(open(f))["assets"])
json.dump(m, open(t, "w"), indent=1)
PY
[ -f engine-wasm/pkg/forever_trainer_engine_bg.wasm ] && cp engine-wasm/pkg/forever_trainer_engine.js engine-wasm/pkg/forever_trainer_engine_bg.wasm app/public/engine/
cp profile/profile.json app/public/profile/profile.json
tar -czf $out/source.tgz app/src contracts
cd app
pnpm exec vite build --outDir $out/dist --emptyOutDir 2>&1 | grep -E "built in|rror" | cut -c1-200
du -sh $out/dist | cut -f1
