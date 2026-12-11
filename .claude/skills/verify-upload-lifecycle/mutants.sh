#!/usr/bin/env bash
set -uo pipefail

skill_dir="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
model="$(cd "$skill_dir/model" && pwd)"
caught_by_invariants=(endAnyAttempt destroyWithoutCancelCheck settleIgnoresFileIdChange settleWithoutCanSettle cancelKeepsQueue retryIgnoresShownFile noAwaitRemoval retryInsertsWithoutRecord cancelAnyAttempt removeClaimedRow claimOutsideWrite claimOnActiveDatabase)
equivalent=(noCancelCheckInCatch reopenSkipsPendingRemoval)
out="$(mktemp -d "${TMPDIR:-/tmp}/verify-upload-lifecycle-mutants.XXXXXX")"
status=0

run_mutant() {
	local mutant="$1"
	mkdir -p "$out/$mutant"
	cp "$model/UploadLifecycle.tla" "$out/$mutant/"
	sed "s/Mutant = \"none\"/Mutant = \"$mutant\"/" "$model/UploadLifecycle.cfg" >"$out/$mutant/UploadLifecycle.cfg"
	(cd "$out/$mutant" && timeout 60 pnpm dlx everystate@0.4.6 -workers auto -json UploadLifecycle.tla 2>/dev/null | tail -1)
}

field() {
	node -e 'const r = JSON.parse(process.argv[1] || "{}"); console.log(r[process.argv[2]] ?? "")' "$1" "$2"
}

for mutant in "${caught_by_invariants[@]}"; do
	result="$(run_mutant "$mutant")"
	if [ "$(field "$result" status)" = invariant ]; then
		echo "CAUGHT     $mutant -> $(field "$result" name)"
	else
		echo "MISSED     $mutant ($(field "$result" status))"
		status=1
	fi
done

for mutant in "${equivalent[@]}"; do
	result="$(run_mutant "$mutant")"
	if [ "$(field "$result" status)" = ok ]; then
		echo "EQUIVALENT $mutant (no rule can see it; see SKILL.md)"
	else
		echo "CAUGHT     $mutant -> $(field "$result" name): no longer equivalent, move it to caught_by_invariants"
		status=1
	fi
done

exit "$status"
