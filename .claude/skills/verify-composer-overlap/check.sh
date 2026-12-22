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

everystate() {
	pnpm -s dlx everystate@0.4.6 "$@"
}

model() {
	(cd "$SKILL_DIR/model" && everystate -config "$2.cfg" -workers auto "$1.tla" >"$WORK/$2.out" 2>&1)
}

holds() {
	local module="$1" config="$2" rule="$3" label="$4"
	model "$module" "$config"
	case $? in
		0) echo "PASS    $label: $rule holds" ;;
		12)
			echo "FAIL    $label: $rule breaks (see $WORK/$config.out)"
			return 1
			;;
		*)
			echo "ERROR   $label: the model did not check (see $WORK/$config.out)"
			return 2
			;;
	esac
}

breaks() {
	local module="$1" config="$2" rule="$3" label="$4"
	model "$module" "$config"
	if [ $? -eq 12 ]; then
		echo "CAUGHT  control: $label breaks $rule"
	else
		echo "ERROR   control: $label should break $rule (see $WORK/$config.out)"
		return 2
	fi
}

real_list() {
	(cd "$REPO_ROOT" && pnpm -s jest -c "$SKILL_DIR/harness/jest.config.js" --ci >"$WORK/jest.log" 2>&1)
	if [ $? -eq 0 ]; then
		echo "PASS    real list: every case"
		return
	fi
	if ! grep -q "^Tests:" "$WORK/jest.log" || grep -q "Test suite failed to run" "$WORK/jest.log"; then
		echo "ERROR   the real list harness did not run (see $WORK/jest.log)"
		return 2
	fi
	grep "✕" "$WORK/jest.log" | sed -E 's/^ *✕ (.*) \([0-9]+ ms\)$/FAIL    real list: \1/'
	echo "        $(grep "^Tests:" "$WORK/jest.log") (see $WORK/jest.log)"
	return 1
}

real_anchor() {
	local dir="$WORK/native" failed=0 trace
	"$SKILL_DIR/harness/native/run.sh" "$REPO_ROOT/modules/room-list-anchor/ios/RoomListAnchorView.swift" "$dir" >"$WORK/native.tsv" 2>"$WORK/native.log"
	if ! grep -qE "^(PASS|FAIL)" "$WORK/native.tsv"; then
		echo "ERROR   the real RoomListAnchorView did not compile or run, it needs Xcode (see $WORK/native.log)"
		return 2
	fi
	if grep "^FAIL" "$WORK/native.tsv" >"$WORK/native-failures.tsv"; then
		awk -F '\t' '{ print "FAIL    real RoomListAnchorView: " $2 ": " $3 }' "$WORK/native-failures.tsv"
		failed=1
	fi
	echo "        real RoomListAnchorView: $(grep -c "^PASS" "$WORK/native.tsv") of $(wc -l <"$WORK/native.tsv" | tr -d ' ') orders pass"

	sed '/^INVARIANTS/d' "$SKILL_DIR/model/ScrollBeforeLayout.cfg" >"$dir/traces.cfg"
	local pids=()
	for trace in "$dir"/traces/*.jsonl; do
		(cd "$SKILL_DIR/model" && everystate conform -config "$dir/traces.cfg" -trace "$trace" ScrollBeforeLayout.tla >"${trace%.jsonl}.out" 2>&1) &
		pids+=($!)
	done
	local strayed=0 pid
	for pid in "${pids[@]}"; do
		wait "$pid" || strayed=$((strayed + 1))
	done
	if [ $strayed -gt 0 ]; then
		echo "DRIFT   $strayed runs of the real RoomListAnchorView left ScrollBeforeLayout.cfg (see $dir/traces)"
		return 1
	fi
	echo "CONFORM ${#pids[@]} runs of the real RoomListAnchorView follow ScrollBeforeLayout.cfg"
	return $failed
}

JOBS=()
start() {
	"$@" >"$WORK/job-${#JOBS[@]}" 2>&1 &
	JOBS+=($!)
}

start holds BottomRow BottomRow BottomRowStays "model of the current code"
start breaks BottomRow AbsoluteControl BottomRowStays "an absolute scrollToOffset from JavaScript"
start holds ScrollBeforeLayout ScrollBeforeLayout ScrollBeforeLayoutKept "model of the current code"
start breaks ScrollBeforeLayout ScrollBeforeLayoutAbsolute ScrollBeforeLayoutKept "an anchor that writes back the offset from before the cover change"
start breaks ScrollBeforeLayout ScrollBeforeLayoutControl ScrollBeforeLayoutKept "an anchor that ignores UIKit's clamp"
start holds FollowEnd FollowEnd LastMessageAboveComposer "model of the current code"
start breaks FollowEnd FollowEndControl LastMessageAboveComposer "a list that ignores the footer layout"
start real_list
start real_anchor

for index in "${!JOBS[@]}"; do
	wait "${JOBS[$index]}"
	code=$?
	[ $code -gt $STATUS ] && STATUS=$code
	cat "$WORK/job-$index"
done
exit $STATUS
