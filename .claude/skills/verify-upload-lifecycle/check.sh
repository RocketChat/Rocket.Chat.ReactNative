#!/usr/bin/env bash
set -uo pipefail

skill_dir="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
skill_dir="$(cd "$skill_dir" && pwd)"
repo="$(git -C "$skill_dir" rev-parse --show-toplevel)"
model="$skill_dir/model"
everystate=(pnpm dlx everystate@0.4.6)
known_findings=(RetryNeverRepostsShownFile FailedSendShowsTryAgain)
out="$(mktemp -d "${TMPDIR:-/tmp}/verify-upload-lifecycle.XXXXXX")"
deadline=$((SECONDS + 60))
status=0

echo "output: $out"

bounded() {
	local left=$((deadline - SECONDS))
	[ "$left" -gt 0 ] || return 124
	timeout "$left" "$@"
}

stop_when_out_of_time() {
	if [ "$SECONDS" -ge "$deadline" ]; then
		echo "TIMEOUT  stopped at 60 s; nothing is certified"
		exit 3
	fi
}

json_field() {
	node -e 'const r = JSON.parse(process.argv[1]); console.log(r[process.argv[2]] ?? "")' "$1" "$2"
}

started=$SECONDS
result="$(cd "$model" && bounded "${everystate[@]}" -workers auto -json UploadLifecycle.tla 2>"$out/invariants.err" | tail -1)"
stop_when_out_of_time
if [ "$(json_field "$result" status)" = ok ]; then
	echo "HOLDS    every invariant in UploadLifecycle.cfg ($(json_field "$result" distinct) distinct states, $((SECONDS - started)) s)"
else
	echo "BREAKS   $(json_field "$result" name) (read it with /statechart on model/UploadLifecycle.tla)"
	echo "$result" >"$out/invariants.json"
	status=1
fi

for finding in "${known_findings[@]}"; do
	mkdir -p "$out/$finding"
	cp "$model/UploadLifecycle.tla" "$out/$finding/"
	sed -n '1,/^INVARIANTS/p' "$model/Findings.cfg" | sed '$d' >"$out/$finding/UploadLifecycle.cfg"
	printf 'INVARIANTS %s\n' "$finding" >>"$out/$finding/UploadLifecycle.cfg"
	result="$(cd "$out/$finding" && bounded "${everystate[@]}" -workers auto -json UploadLifecycle.tla 2>/dev/null | tail -1)"
	stop_when_out_of_time
	if [ "$(json_field "$result" status)" = invariant ] && [ "$(json_field "$result" name)" = "$finding" ]; then
		echo "FINDING  $finding still breaks, as recorded in SKILL.md"
	else
		echo "CHANGED  $finding no longer breaks: confirm the fix, then move it to the holding rules in SKILL.md and UploadLifecycle.cfg"
		status=1
	fi
done

traces="$out/traces"
mkdir -p "$traces"
if ! (cd "$repo" && UPLOAD_LIFECYCLE_TRACE_DIR="$traces" bounded pnpm -s test --ci "$skill_dir/__tests__/uploadLifecycle.conform.test.ts" >"$out/jest.log" 2>&1); then
	stop_when_out_of_time
	echo "FAILS    the conformance test (log: $out/jest.log)"
	exit 1
fi
for trace in "$traces"/*.jsonl; do
	name="$(basename "$trace" .jsonl)"
	if (cd "$model" && bounded "${everystate[@]}" conform -hidden 3 -trace "$trace" UploadLifecycle.tla >"$out/conform-$name.log" 2>&1); then
		echo "CONFORMS $name"
	else
		stop_when_out_of_time
		echo "DRIFT    $name does not conform (log: $out/conform-$name.log)"
		status=1
	fi
done

echo "wall clock: $SECONDS s"
exit "$status"
