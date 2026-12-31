#!/bin/bash
set -euo pipefail
SOURCE_ROOT="${1:?Usage: create-icon.sh <source-root>}"
ASSET="$SOURCE_ROOT/assets/marusya-dark.png"
ICONSET="$SOURCE_ROOT/assets/marusya.iconset"
OUTPUT="$SOURCE_ROOT/assets/marusya-dark.icns"

[[ -f "$ASSET" ]] || { echo "Missing macOS icon source: $ASSET" >&2; exit 1; }
rm -rf "$ICONSET"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$ASSET" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" "$ASSET" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$OUTPUT"
rm -rf "$ICONSET"
file "$OUTPUT"
