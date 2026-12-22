#!/usr/bin/env bash
set -uo pipefail

DEADLINE_SECONDS="${DEADLINE_SECONDS:-60}"
if [ -z "${VERIFY_UNDER_DEADLINE:-}" ]; then
	TIMEOUT_BIN="$(command -v timeout || command -v gtimeout || true)"
	if [ -z "$TIMEOUT_BIN" ]; then
		echo "ERROR   no timeout command (GNU coreutils) to stop the check at ${DEADLINE_SECONDS}s"
		exit 2
	fi
	VERIFY_UNDER_DEADLINE=1 "$TIMEOUT_BIN" "$DEADLINE_SECONDS" "$0" "$@"
	code=$?
	[ $code -eq 124 ] && echo "TIMEOUT the check ran past ${DEADLINE_SECONDS}s and certifies nothing"
	exit $code
fi

SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
echo "Tool output: $WORK"

model() {
	(cd "$SKILL_DIR/model" && pnpm -s dlx everystate@0.4.6 -config "$1" -workers auto BottomRow.tla >"$WORK/$1.out" 2>&1)
}

model BottomRow.cfg
case $? in
	0) echo "PASS    model of the current code: BottomRowStays holds" ;;
	12) echo "FAIL    model of the current code: BottomRowStays breaks (see $WORK/BottomRow.cfg.out)"; STATUS=1 ;;
	*) echo "ERROR   the model did not check (see $WORK/BottomRow.cfg.out)"; STATUS=2 ;;
esac

model AbsoluteControl.cfg
if [ $? -eq 12 ]; then
	echo "CAUGHT  control: an absolute scrollToOffset from JavaScript breaks BottomRowStays"
else
	echo "ERROR   control: the absolute correction should break the rule (see $WORK/AbsoluteControl.cfg.out)"
	STATUS=2
fi

cd "$REPO_ROOT" || exit 2
if pnpm -s jest -c "$SKILL_DIR/harness/jest.config.js" --ci >"$WORK/jest.log" 2>&1; then
	echo "PASS    real list: the bottom row stays in every case"
else
	grep -E "✕|^Tests:" "$WORK/jest.log" || echo "ERROR   the harness did not run"
	echo "FAIL    real list (see $WORK/jest.log)"
	STATUS=1
fi
exit $STATUS
