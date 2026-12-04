#!/usr/bin/env bash
set -euo pipefail
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
IOS_MODEL="${IOS_MODEL:-$SKILL_DIR/model/ios-animated-emoji.ts}"
ANDROID_MODEL="${ANDROID_MODEL:-$SKILL_DIR/model/android-animated-emoji.ts}"
PLATFORMS="${PLATFORMS:-ios android-api26 android-api28}"
UIKIT_REDRAWS_ON_WINDOW_ENTRY="${UIKIT_REDRAWS_ON_WINDOW_ENTRY:-true}"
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
MODE=$([ -z "$SKIPPED" ] && echo all || echo "skip-$(echo $SKIPPED | tr ' ' '+' | sed 's/known-//g')")
[ "$UIKIT_REDRAWS_ON_WINDOW_ENTRY" = false ] && MODE="$MODE-uikit-keeps-stale-layer"
echo "skipped known findings: ${SKIPPED:-none}   tool: $TLA_TS"

failed=0

# Labels a failing trace with the known findings its ghost state or property points at.
label_known() {
  local platform=$1 name=$2 out=$3 known=""
  case "$platform:$name" in
  esac
  echo "${known:- none (new)}"
}

check_one() {
  local platform=$1 module=$2 kind=$3 name=$4
  printf 'SPECIFICATION Spec\n%s %s\n' "$kind" "$name" >"$name.cfg"
  local out="$name.out"
  pnpm dlx "$TLA_TS" "$module.tla" -config "$name.cfg" >"$out" 2>&1 || true
  local counts
  counts=$(grep -E "states generated" "$out" | tail -1 | sed 's/, [0-9]* states left on queue\.//')
  if grep -qE "^Error: (Invariant|Temporal property|Action property) $name" "$out"; then
    failed=1
    echo "FAIL $platform $name   ($counts)"
    grep -E "^State [0-9]+: <|^Back to state" "$out" | sed -E 's/ line [0-9]+, col.*//; s/^/       /'
    echo "     matches known findings:$(label_known "$platform" "$name" "$out")"
  elif grep -q "No error has been found" "$out"; then
    echo "PASS $platform $name   ($counts)"
  else
    failed=1
    echo "ERROR $platform $name (see $PWD/$out)"
  fi
}

run_platform() {
  local platform=$1 model=$2 base=$3 module=$4
  local work="$REPO_ROOT/.scratch/verify-animated-emoji/run-$MODE/$platform"
  mkdir -p "$work"
  cp "$model" "$work/$base.ts"
  cp "$SKILL_DIR/model/$base.view.ts" "$work/$base.view.ts"
  case "$platform" in
    ios)
      {
        printf 'export const UIKIT_REDRAWS_ON_WINDOW_ENTRY: boolean = %s;\n' "$UIKIT_REDRAWS_ON_WINDOW_ENTRY"
      } >"$work/ios-mode.ts" ;;
    android-api*)
      {
        printf 'export const API_LEVEL: number = %s;\n' "${platform#android-api}"
      } >"$work/android-mode.ts" ;;
  esac
  cd "$work"
  echo "== $platform   model: $model   output: $work"
  pnpm dlx "$TLA_TS" "$base.ts" >full.out 2>&1 || true
  if [ ! -f "$module.cfg" ] || grep -q "TlaTypeScriptError" full.out; then
    cat full.out
    exit 2
  fi
  local name
  for name in $(sed -n 's/^INVARIANTS //p' "$module.cfg"); do check_one "$platform" "$module" INVARIANT "$name"; done
  for name in $(sed -n 's/^PROPERTIES //p' "$module.cfg"); do check_one "$platform" "$module" PROPERTY "$name"; done
}

for platform in $PLATFORMS; do
  case "$platform" in
    ios) run_platform ios "$IOS_MODEL" ios-animated-emoji IosAnimatedEmoji ;;
    android-api26 | android-api28) run_platform "$platform" "$ANDROID_MODEL" android-animated-emoji AndroidAnimatedEmoji ;;
    *) echo "unknown platform: $platform (ios, android-api26, android-api28)"; exit 2 ;;
  esac
done
exit $failed
