#!/usr/bin/env bash
set -uo pipefail

TLA_TS="tla-ts@0.0.10"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
MODEL="videoThumbnail"
LIMIT="${LIMIT:-58}"
SLICES="${SLICES:-1}"

echo "Tool output: $WORK"

source "$SKILL_DIR/anchors.sh"
source "$SKILL_DIR/tlc.sh"
check_anchors

run_shard() {
	local slice="$1" dir="$WORK/shard-$1"
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$MODEL.ts" "$dir/$MODEL.ts" "$slice" "$SLICES" <<'PY' || { echo "STALE a liveness rule (pendingEntrySettles, uploadNeverHangs) or the SLICE constants are gone from the model"; return 1; }
import sys
source, target, slice_, slices = sys.argv[1:5]
text = open(source).read()
for rule, condition in (("pendingEntrySettles", "entrySettled"), ("uploadNeverHangs", "uploadDone")):
    liveness = f"/** @leadsTo {condition} */\nexport const {rule} = "
    if liveness not in text:
        sys.exit(1)
    text = text.replace(liveness, f"const {rule} = ", 1)
if slices != "1":
    for find, replace in (("const SLICES = 64;", f"const SLICES = {slices};"), ("const SLICE: number = -1;", f"const SLICE: number = {slice_};")):
        if find not in text:
            sys.exit(1)
        text = text.replace(find, replace, 1)
open(target, "w").write(text)
PY
	local label="current code"
	[ "$SLICES" = "1" ] || label="current code, shard $slice of $SLICES"
	local start=$SECONDS
	run_tlc "$dir" 2>/dev/null
	local code=$? took=$((SECONDS - start))
	if grep -q "Invariant [A-Za-z]* is violated" "$dir/tlc.out"; then
		echo "FAIL  $label: $(grep -o "Invariant [A-Za-z]* is violated" "$dir/tlc.out" | head -1) (${took}s, see $dir/tlc.out)"
		return 1
	elif grep -q "Deadlock reached" "$dir/tlc.out"; then
		echo "FAIL  $label: deadlock (${took}s, see $dir/tlc.out)"
		return 1
	elif [ $code -eq 124 ]; then
		echo "TIMEOUT $label: stopped at ${LIMIT}s before TLC finished (see $dir/tlc.out)"
		return 1
	elif [ $code -ne 0 ] || ! grep -q "Model checking completed. No error has been found." "$dir/tlc.out"; then
		echo "ERROR $label: the model did not check (${took}s, see $dir/tlc.out)"
		return 1
	fi
	[ "$SLICES" = "1" ] || echo "PASS  $label (${took}s)"
}

if [ "$SLICES" = "1" ]; then
	run_shard -1 || STATUS=1
else
	for slice in ${SHARDS:-$(seq 0 $((SLICES - 1)))}; do
		run_shard "$slice" || STATUS=1
	done
fi

if [ $STATUS -eq 0 ]; then
	echo "PASS  current code: every invariant holds"
fi

exit $STATUS
