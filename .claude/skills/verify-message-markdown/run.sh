#!/usr/bin/env bash
set -euo pipefail
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
BINARY="$REPO_ROOT/.scratch/verify-message-markdown/md4c_cli"
PARSER_SOURCES="$REPO_ROOT/node_modules/react-native-enriched-markdown/cpp"
if [ ! -x "$BINARY" ] || [ -n "$(find "$PARSER_SOURCES/parser" "$PARSER_SOURCES/enrmrkd" "$SKILL_DIR/harness/md4c_cli.cpp" -newer "$BINARY" -print -quit)" ]; then
  "$SKILL_DIR/harness/build.sh" >/dev/null
fi
[ -d "$SKILL_DIR/harness/node_modules/fast-check" ] || (cd "$SKILL_DIR/harness" && bun install --frozen-lockfile >/dev/null 2>&1 || bun install >/dev/null)
cd "$REPO_ROOT"
exec bun "$SKILL_DIR/harness/check.ts"
