#!/usr/bin/env bash
set -euo pipefail
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
MODEL="${MODEL:-$SKILL_DIR/model/parse-store.ts}"
TLA_TS="tla-ts@0.0.10"
KNOWN_FINDINGS=""
case "${SKIP_KNOWN:-0}" in
  0) SKIPPED="" ;;
  1) SKIPPED="$KNOWN_FINDINGS" ;;
  *) SKIPPED="${SKIP_KNOWN//,/ }" ;;
esac
for name in $SKIPPED; do
  case " $KNOWN_FINDINGS " in *" $name "*) ;; *) echo "unknown finding in SKIP_KNOWN: $name (known: $KNOWN_FINDINGS)"; exit 2 ;; esac
done
skips() { case " $SKIPPED " in *" $1 "*) echo true ;; *) echo false ;; esac; }
MODE=$([ -z "$SKIPPED" ] && echo all || echo "skip-$(echo $SKIPPED | tr ' ' '+')")
WORK="$REPO_ROOT/.scratch/verify-parse-store/run-$MODE"
mkdir -p "$WORK"
cp "$MODEL" "$WORK/parse-store.ts"
cp "$SKILL_DIR/model/parse-store.view.ts" "$WORK/parse-store.view.ts"
cd "$WORK"
echo "model: $MODEL"
echo "skipped known findings: ${SKIPPED:-none}   mode: $MODE   tool: $TLA_TS   output: $WORK"

status=0
pnpm dlx "$TLA_TS" parse-store.ts >full.out 2>&1 || status=$?
if [ ! -f ParseStore.cfg ] || grep -q "TlaTypeScriptError" full.out; then
  cat full.out
  exit 2
fi

invariants=$(sed -n 's/^INVARIANTS //p' ParseStore.cfg)
properties=$(sed -n 's/^PROPERTIES //p' ParseStore.cfg)
failed=0
check_one() {
  local kind=$1 name=$2
  printf 'SPECIFICATION Spec\n%s %s\n' "$kind" "$name" >"$name.cfg"
  local out="$name.out"
  pnpm dlx "$TLA_TS" ParseStore.tla -config "$name.cfg" >"$out" 2>&1 || true
  local counts
  counts=$(grep -E "states generated" "$out" | tail -1 | sed 's/, 0 states left on queue\.//')
  if grep -qE "^Error: (Invariant|Temporal property) $name" "$out"; then
    failed=1
    local known=" none (new)"
    echo "FAIL $name   ($counts)"
    grep -E "^State [0-9]+: <|^Back to state" "$out" | sed -E 's/ line [0-9]+, col.*//; s/^/       /'
    echo "     matches known findings:$known"
  elif grep -q "No error has been found\|Model checking completed" "$out" || [ -n "$counts" ]; then
    echo "PASS $name   ($counts)"
  else
    failed=1
    echo "ERROR $name (see $WORK/$out)"
  fi
}
for name in $invariants; do check_one INVARIANT "$name"; done
for name in $properties; do check_one PROPERTY "$name"; done
exit $failed
