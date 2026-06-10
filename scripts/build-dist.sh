#!/usr/bin/env bash
# Build the distributable npm bundle from the Gleam sources + the TS wrapper.
#
#   dist/index.mjs   — ESM bundle (Gleam output inlined; node:crypto external)
#   dist/index.d.ts  — TypeScript declarations
#
# Requires: gleam, and the dev deps `esbuild` + `typescript` (npm install).
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> gleam build (JS target)"
gleam build

echo "==> esbuild: bundle ts/index.ts -> dist/index.js"
npx esbuild ts/index.ts \
  --bundle \
  --format=esm \
  --platform=node \
  --target=node18 \
  --outfile=dist/index.mjs \
  --log-level=warning

echo "==> tsc: emit dist/index.d.ts"
npx tsc

# The internal bridge declarations reference the (un-shipped) Gleam build
# output; index.d.ts doesn't import them, so drop them to keep the published
# types self-contained.
rm -f dist/gleam.d.ts dist/raw.d.ts

echo "==> done"
ls -lh dist/
