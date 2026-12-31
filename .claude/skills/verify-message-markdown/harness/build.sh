#!/usr/bin/env bash
set -euo pipefail
HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$HARNESS_DIR" rev-parse --show-toplevel)"
CPP_ROOT="$REPO_ROOT/node_modules/react-native-enriched-markdown/cpp"
OUT_DIR="$REPO_ROOT/.scratch/verify-message-markdown"
mkdir -p "$OUT_DIR"
clang -O2 -I "$CPP_ROOT" -c "$CPP_ROOT/enrmrkd/enrmrkd.c" -o "$OUT_DIR/enrmrkd.o"
clang -O2 -I "$CPP_ROOT" -c "$CPP_ROOT/enrmrkd/enrmrkd-entity.c" -o "$OUT_DIR/enrmrkd-entity.o"
clang++ -O2 -std=c++17 -I "$CPP_ROOT" -I "$CPP_ROOT/enrmrkd" \
  "$HARNESS_DIR/md4c_cli.cpp" "$CPP_ROOT/wasm/ASTSerializer.cpp" "$CPP_ROOT/parser/MD4CParser.cpp" \
  "$OUT_DIR/enrmrkd.o" "$OUT_DIR/enrmrkd-entity.o" -o "$OUT_DIR/md4c_cli"
echo "$OUT_DIR/md4c_cli"
