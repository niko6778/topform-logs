set -euo pipefail
source kit/versions.sh
root=$PWD
mkdir -p kit-out wasm-cache
git clone -q --filter=blob:none https://github.com/nordens-paris/tools.git pm
git -C pm checkout -q "$PM_COMMIT"
cd pm/tools/parse-mirror
npm ci --ignore-scripts --no-audit --no-fund >/dev/null
# 1. Selve simulatoren
if [ ! -f "$root/wasm-cache/wowsim.wasm.gz" ]; then
  git clone -q --depth 1 -b "$WOWSIMS" https://github.com/wowsims/forever.git "$root/forever"
  (cd "$root/forever" && v=$(go list -m -f '{{.Version}}' google.golang.org/protobuf) && go install "google.golang.org/protobuf/cmd/protoc-gen-go@$v")
  export PATH="$PATH:$(go env GOPATH)/bin"
  node node_modules/@protobuf-ts/protoc/install.js 2>/dev/null || true
  node scripts/build-wowsims.mjs "$root/forever" --wasm-only
  cp web/public/sim/wowsim.wasm.gz web/public/sim/wasm_exec.js "$root/wasm-cache/"
fi
cp "$root"/wasm-cache/* "$root/kit-out/"
# 2. Værktøjerne: simkit.js til browseren, deep.mjs til GitHub-jobbet
mkdir -p kit && cp "$root"/kit/*.ts "$root"/kit/bundle.mjs kit/
node kit/bundle.mjs "$root/kit-out"
cp ../../LICENSE "$root/kit-out/LICENSE-parse-mirror"
cp "$root/forever/LICENSE" "$root/wasm-cache/LICENSE-wowsims" 2>/dev/null || true
cp "$root/wasm-cache/LICENSE-wowsims" "$root/kit-out/" 2>/dev/null || true
echo "{\"wowsims\":\"$WOWSIMS\",\"built\":\"$(date -u +%FT%TZ)\"}" > "$root/kit-out/version.json"
ls -la "$root/kit-out"
