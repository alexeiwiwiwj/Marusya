#!/bin/bash
set -euo pipefail
SOURCE_ROOT="${1:?Usage: prepare-bundled-ai.sh <source-root>}"
RUNTIME_ROOT="$SOURCE_ROOT/vendor/bundled-ai"
MODELS_ROOT="$RUNTIME_ROOT/models"
BUILD_ROOT="${RUNNER_TEMP:-$(mktemp -d)}/marusya-llama.cpp"
LLAMA_COMMIT="12994e6f6b5456ad374b9f48846cbfe493cbae04"
QWEN_FILE="qwen2.5-0.5b-instruct-q4_k_m.gguf"
QWEN_URL="https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/df5bf01389a39c743ab467d734bf501681e041c5/qwen2.5-0.5b-instruct-q4_k_m.gguf"
QWEN_SHA="74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"
U2NET_URL="https://huggingface.co/edgetools/u2netp/resolve/main/u2netp.onnx"
U2NET_SHA="309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"

if [[ "$(uname -s)" != "Darwin" || "$(uname -m)" != "arm64" ]]; then
  echo "This script must run on an Apple Silicon macOS runner." >&2
  exit 1
fi

mkdir -p "$RUNTIME_ROOT/runtime" "$MODELS_ROOT"
rm -rf "$BUILD_ROOT"
mkdir -p "$BUILD_ROOT"

# Build llama.cpp from a fixed upstream commit with Metal enabled. The native
# build avoids shipping a Windows runtime or an unverified prebuilt binary.
git clone --filter=blob:none --no-checkout https://github.com/ggml-org/llama.cpp.git "$BUILD_ROOT/source"
git -C "$BUILD_ROOT/source" fetch --depth 1 origin "$LLAMA_COMMIT"
git -C "$BUILD_ROOT/source" checkout --detach FETCH_HEAD
ACTUAL_COMMIT="$(git -C "$BUILD_ROOT/source" rev-parse HEAD)"
[[ "$ACTUAL_COMMIT" == "$LLAMA_COMMIT" ]] || { echo "Unexpected llama.cpp commit: $ACTUAL_COMMIT" >&2; exit 1; }

cmake -S "$BUILD_ROOT/source" -B "$BUILD_ROOT/build" \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_OSX_DEPLOYMENT_TARGET=13.0 \
  -DGGML_METAL=ON \
  -DLLAMA_BUILD_SERVER=ON \
  -DLLAMA_BUILD_TESTS=OFF \
  -DLLAMA_BUILD_EXAMPLES=OFF \
  -DLLAMA_CURL=OFF
cmake --build "$BUILD_ROOT/build" --config Release --parallel 3 --target llama-server

SERVER="$(find "$BUILD_ROOT/build" -type f -name llama-server -perm -111 -print -quit)"
[[ -n "$SERVER" ]] || { echo "CMake build did not produce llama-server." >&2; exit 1; }
mkdir -p "$RUNTIME_ROOT/runtime"
cp -R "$(dirname "$SERVER")/." "$RUNTIME_ROOT/runtime/"
chmod 755 "$RUNTIME_ROOT/runtime/llama-server"
file "$RUNTIME_ROOT/runtime/llama-server"
lipo -archs "$RUNTIME_ROOT/runtime/llama-server" | grep -qw arm64
"$RUNTIME_ROOT/runtime/llama-server" --version
DEVICE_LIST="$(DYLD_LIBRARY_PATH="$RUNTIME_ROOT/runtime" "$RUNTIME_ROOT/runtime/llama-server" --list-devices)"
printf '%s\n' "$DEVICE_LIST"
# llama.cpp names its Apple Metal backend devices MTL0, MTL1, etc.
if ! grep -Eiq '(^|[[:space:]])(MTL[0-9]+|Metal[0-9]*):' <<<"$DEVICE_LIST"; then
  echo "The Apple Silicon llama.cpp build does not expose a Metal device." >&2
  exit 1
fi

fetch_verified() {
  local url="$1"
  local destination="$2"
  local expected="$3"
  local temporary="${destination}.part"
  if [[ -f "$destination" ]] && [[ "$(shasum -a 256 "$destination" | awk '{print $1}')" == "$expected" ]]; then
    echo "Verified cached asset: $(basename "$destination")"
    return
  fi
  rm -f "$temporary"
  curl --fail --location --retry 4 --retry-all-errors --connect-timeout 20 --output "$temporary" "$url"
  local actual
  actual="$(shasum -a 256 "$temporary" | awk '{print $1}')"
  [[ "$actual" == "$expected" ]] || { rm -f "$temporary"; echo "SHA-256 mismatch for $(basename "$destination"): $actual" >&2; exit 1; }
  mv "$temporary" "$destination"
}

fetch_verified "$QWEN_URL" "$MODELS_ROOT/$QWEN_FILE" "$QWEN_SHA"
fetch_verified "$U2NET_URL" "$MODELS_ROOT/u2netp.onnx" "$U2NET_SHA"

# The full CMake output directory includes the dylibs referenced by llama-server.
# Generate the integrity manifest from the exact files shipped in the app.
node --input-type=commonjs - "$SOURCE_ROOT" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(process.argv[2], 'vendor/bundled-ai');
const relative = value => path.relative(root, value).split(path.sep).join('/');
const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(directory, entry.name);
  return entry.isDirectory() ? walk(full) : [full];
});
const server = path.join(root, 'runtime/llama-server');
if (!fs.existsSync(server)) throw new Error('Missing native llama-server executable.');
const runtimeFiles = walk(path.join(root, 'runtime'));
if (!runtimeFiles.includes(server) || runtimeFiles.length < 1) throw new Error('llama-server is not in the runtime integrity set.');
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const entry = file => ({ path: relative(file), bytes: fs.statSync(file).size, sha256: digest(file) });
const manifest = {
  schemaVersion: 1,
  platform: 'darwin',
  arch: 'arm64',
  serverExecutable: 'runtime/llama-server',
  model: entry(path.join(root, 'models/qwen2.5-0.5b-instruct-q4_k_m.gguf')),
  backgroundModel: entry(path.join(root, 'models/u2netp.onnx')),
  runtimeFiles: runtimeFiles.map(entry)
};
const integritySource = `'use strict';\n\n// Generated by macos/scripts/prepare-bundled-ai.sh. Do not edit by hand.\nmodule.exports = Object.freeze(${JSON.stringify(manifest, null, 2)});\n`;
fs.writeFileSync(path.resolve(process.argv[2], 'src/bundled-ai-integrity.cjs'), integritySource);
fs.writeFileSync(path.join(root, 'bundle-manifest.json'), `${JSON.stringify({ ...manifest, backgroundRemovalModel: { ...manifest.backgroundModel } }, null, 2)}\n`);
console.log(`Integrity manifest generated for ${runtimeFiles.length} native runtime files.`);
NODE

# Confirm both model assets are present and non-empty before packaging.
test -s "$MODELS_ROOT/$QWEN_FILE"
test -s "$MODELS_ROOT/u2netp.onnx"
echo "macOS Apple Silicon local AI runtime and models prepared."
