#!/usr/bin/env bash
# Build Seal Wallet: bundles src/ into dist/, makes a deterministic zip (same source -> same bytes) and lists checksums.
# Needs Node.js 20+ and pnpm 10.  Usage:  pnpm install --frozen-lockfile && bash build.sh
set -euo pipefail
cd "$(dirname "$0")"
sha() { if command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi }
V=$(node -p "require('./static/manifest.json').version")
rm -rf dist && mkdir -p dist/icons
# the esbuild CLI flags as before (esm, iife for content/inpage, minify, chrome116), plus the Private Swap input check: see build-ext.mjs
node build-ext.mjs
cp static/manifest.json static/panel.html static/approve.html static/panel.css dist/
cp static/icons/*.png dist/icons/
# Ops (private test build): the circuits' WebAssembly module and the circuit files + production proving keys
if [ -d static/ops ]; then cp -r static/ops dist/; fi
# the extension must contain no remote code and no eval
if grep -lE "https?://[^\"' ]+\.js\b|\beval\(|new Function\(" dist/*.js; then echo "refused: remote code or eval found"; exit 1; fi
node zip.cjs "seal-wallet-$V.zip"
( cd dist && find . -type f | sed 's#^\./##' | LC_ALL=C sort | while read -r f; do sha "$f"; done ) > "seal-wallet-$V.files.sha256"
sha "seal-wallet-$V.zip"
