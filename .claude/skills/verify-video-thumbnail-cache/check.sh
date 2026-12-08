#!/usr/bin/env bash
set -uo pipefail

TLA_TS="tla-ts@0.0.10"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
MODEL="videoThumbnail"

echo "Tool output: $WORK"

source "$SKILL_DIR/anchors.sh"
check_anchors

python3 - "$SKILL_DIR/model/$MODEL.ts" "$WORK/$MODEL.ts" <<'PY' || { echo "STALE a liveness rule (pendingEntrySettles, uploadNeverHangs) is gone from the model"; exit 1; }
import sys
source, target = sys.argv[1:3]
text = open(source).read()
for rule, condition in (("pendingEntrySettles", "entrySettled"), ("uploadNeverHangs", "uploadDone")):
    liveness = f"/** @leadsTo {condition} */\nexport const {rule} = "
    if liveness not in text:
        sys.exit(1)
    text = text.replace(liveness, f"const {rule} = ", 1)
open(target, "w").write(text)
PY

(cd "$WORK" && pnpm dlx "$TLA_TS" "$MODEL.ts" -workers auto >tlc.out 2>&1)
code=$?
if grep -q "Invariant [A-Za-z]* is violated" "$WORK/tlc.out"; then
	echo "FAIL  current code: $(grep -o "Invariant [A-Za-z]* is violated" "$WORK/tlc.out" | head -1) (see $WORK/tlc.out)"
	STATUS=1
elif grep -q "Deadlock reached" "$WORK/tlc.out"; then
	echo "FAIL  current code: deadlock (see $WORK/tlc.out)"
	STATUS=1
elif [ $code -ne 0 ] || ! grep -q "Model checking completed. No error has been found." "$WORK/tlc.out"; then
	echo "ERROR the model did not check (see $WORK/tlc.out)"
	STATUS=1
else
	echo "PASS  current code: every invariant holds"
fi

exit $STATUS
