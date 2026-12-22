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
	if [ $code -eq 124 ]; then
		echo "TIMEOUT the check ran past ${DEADLINE_SECONDS}s and certifies nothing"
	fi
	exit $code
fi

EVERYSTATE="everystate@0.4.6"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
MODEL="ComposerUploadLifecycle"
RULES="ReturnedFileIsNowhereElse FileNeverLost TypedTextNeverLost SentAtMostOnce"
KNOWN_RULES="CancelledFileIsNotSent"
TRACES="sent failed-then-retry not-saved-then-sent double-tap returned-while-editing cancelled"

echo "Tool output: $WORK"

ANCHORS=(
	"app/containers/MessageComposer/MessageComposer.tsx|const textFromInput = composerInputComponentRef.current.getTextAndClear();"
	"app/containers/MessageComposer/MessageComposer.tsx|quotedMessage = await prepareQuoteMessage(textFromInput, quotedMessageIds);"
	"app/containers/MessageComposer/MessageComposer.tsx|restoreUnsavedAttachments(unsaved, textFromInput, quotedMessageIds);"
	"app/containers/MessageComposer/MessageComposer.tsx|composerInputComponentRef.current.setInput(text);"
	"app/containers/MessageComposer/components/ComposerInput.tsx|if (previousAction?.kind === 'edit' && action?.kind !== 'edit') {"
	"app/lib/methods/sendFileMessage/sendAttachments.ts|return result.reason instanceof UploadNotSavedError;"
	"app/lib/methods/sendFileMessage/utils.ts|if (isUploadActive(fileInfo.path, rid) && !isForceTryAgain) {"
	"app/lib/methods/sendFileMessage/utils.ts|throw uploadRecord ? e : new UploadNotSavedError(e);"
	"app/lib/methods/sendFileMessage/utils.ts|!uploadPath || uploadQueue[uploadPath] !== upload;"
	"app/lib/methods/sendFileMessage/sendFileMessageV2.ts|uploadQueue[uploadPath] = upload;"
	"app/lib/methods/sendFileMessage/sendFileMessageV2.ts|await persistUploadError(fileInfo.path, rid);"
	"app/views/RoomView/components/UploadProgress.tsx|await sendFileMessage(rid, item.asPlain() as TSendFileMessageFileInfo, item.tmid, server, user, true);"
	"app/views/ShareView/index.tsx|this.finishShareView(text, this.getSelectedMessageIds());"
)

for anchor in "${ANCHORS[@]}"; do
	file="${anchor%%|*}"
	text="${anchor#*|}"
	if ! grep -qF -- "$text" "$REPO_ROOT/$file"; then
		echo "DRIFT   $file no longer has: $text"
		STATUS=1
	fi
done

everystate() {
	pnpm -s dlx "$EVERYSTATE" "$@"
}

variant() {
	local run="$1" rules="$2"
	shift 2
	local dir="$WORK/$run"
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$MODEL.tla" "$dir/$MODEL.tla" "$@" <<'PY' || return 3
import re
import sys
source, target = sys.argv[1:3]
edits = sys.argv[3:]
text = open(source).read()
for edit in edits:
    switch = re.fullmatch(r"(\w+)=(TRUE|FALSE)", edit)
    if switch:
        text, count = re.subn(rf"(?m)^{switch[1]} == (TRUE|FALSE)$", f"{switch[1]} == {switch[2]}", text)
    else:
        find, replace = edit.split(" ==> ")
        count = text.count(find)
        text = text.replace(find, replace, 1)
    if not count:
        sys.exit(1)
open(target, "w").write(text)
PY
	printf 'SPECIFICATION Spec\n%s\n' "${rules:+INVARIANTS $rules}" >"$dir/$MODEL.cfg"
	(cd "$dir" && everystate -json -workers auto "$MODEL.tla" >checker.out 2>&1)
	local code=$?
	local result
	result="$(tail -1 "$dir/checker.out")"
	case $code in
		0) echo "holds $(node -e 'console.log(JSON.parse(process.argv[1]).distinct)' "$result")" ;;
		11) echo "deadlock" ;;
		12) echo "breaks $(node -e 'console.log(JSON.parse(process.argv[1]).name)' "$result")" ;;
		*)
			echo "ERROR $run: the model did not check (see $dir/checker.out)" >&2
			return 2
			;;
	esac
}

current() {
	local rule="$1" out
	out="$(variant "current-$rule" "$rule")" || return 1
	case $out in
		holds*) echo "PASS    model of the current code: $rule (${out#holds } distinct states)" ;;
		*)
			echo "FAIL    model of the current code: $out (see $WORK/current-$rule/checker.out)"
			return 1
			;;
	esac
}

known() {
	local rule="$1" out
	out="$(variant "known-$rule" "$rule")" || return 1
	echo "KNOWN   $rule, older than the rules above and not counted: $out"
}

states() {
	local out
	out="$(variant states "")" || return 1
	echo "STATES  ${out#holds } distinct states reachable"
}

fixed() {
	local label="$1" out
	shift
	out="$(variant "fixed-$label" "$RULES" "$@")" || return 1
	case $out in
		holds*) echo "HOLDS   fixed variant $label: every rule (${out#holds } distinct states)" ;;
		*)
			echo "FAIL    fixed variant $label: $out"
			return 1
			;;
	esac
}

mutant() {
	local label="$1" rule="$2"
	shift 2
	local out
	out="$(variant "mutant-$label" "$rule" "$@")"
	case $? in
		0) ;;
		3)
			echo "STALE   mutant $label: a mutated text is gone from the model"
			return 1
			;;
		*) return 1 ;;
	esac
	if [ "$out" = "breaks $rule" ]; then
		echo "CAUGHT  mutant $label: $rule"
	else
		echo "MISSED  mutant $label: $rule: $out"
		return 1
	fi
}

real_code() {
	local dir="$WORK/real-code"
	mkdir -p "$dir"
	(cd "$REPO_ROOT" && VERIFY_TRACE_DIR="$dir" pnpm -s jest -c "$SKILL_DIR/harness/jest.config.js" --ci --json --outputFile="$dir/jest.json" >"$dir/jest.log" 2>&1)
	if ! node -e '
		const report = require(process.argv[1]);
		const tests = report.testResults.flatMap(file => file.assertionResults);
		const replays = tests.filter(test => test.ancestorTitles[0] === "replays");
		replays.forEach(test => console.log(`${test.status === "passed" ? "PASS   " : "FAIL   "} real code: ${test.title}`));
		tests.filter(test => test.ancestorTitles[0] !== "replays" && test.status !== "passed").forEach(test => console.log(`FAIL    recorded run did not finish: ${test.title}`));
		process.exit(replays.length > 0 && report.success ? 0 : 1);
	' "$dir/jest.json"; then
		echo "        (see $dir/jest.log)"
		local failed=1
	else
		local failed=0
	fi
	cp "$SKILL_DIR/model/$MODEL.tla" "$dir/$MODEL.tla"
	printf 'SPECIFICATION Spec\n' >"$dir/$MODEL.cfg"
	local trace
	for trace in $TRACES; do
		if [ ! -f "$dir/$trace.jsonl" ]; then
			echo "FAIL    conformance $trace: no recorded run (see $dir/jest.log)"
			failed=1
		elif (cd "$dir" && everystate conform -trace "$trace.jsonl" "$MODEL.tla" >"$trace.out" 2>&1); then
			echo "CONFORMS $trace"
		else
			echo "FAIL    conformance $trace: the real code left the model (see $dir/$trace.out)"
			failed=1
		fi
	done
	return $failed
}

CLEARED_FIRST="ClearsFileBeforeQuoting=TRUE"
TEXT_SAVED="RecordKeepsText=TRUE"
EDIT_KEPT="ReturnedFileEndsEdit=FALSE"

PIDS=()
run() {
	"$@" &
	PIDS+=($!)
}

run real_code
run states
for rule in $RULES; do run current "$rule"; done
for rule in $KNOWN_RULES; do run known "$rule"; done
run fixed text-saved-with-upload "$CLEARED_FIRST" "$EDIT_KEPT" "$TEXT_SAVED"
run fixed text-back-in-composer "$CLEARED_FIRST" "$EDIT_KEPT" "FailedUploadReturnsText=TRUE"
run mutant text-not-saved TypedTextNeverLost "$CLEARED_FIRST" "$EDIT_KEPT" "RecordKeepsText=FALSE" "FailedUploadReturnsText=FALSE"
run mutant file-cleared-after-quote ReturnedFileIsNowhereElse "ClearsFileBeforeQuoting=FALSE" "$EDIT_KEPT" "$TEXT_SAVED"
run mutant second-create-ignored TypedTextNeverLost "ClearsFileBeforeQuoting=FALSE" "$EDIT_KEPT" "$TEXT_SAVED" "SecondCreateReturnsFile=FALSE"
run mutant returned-file-ends-edit TypedTextNeverLost "$CLEARED_FIRST" "$TEXT_SAVED" "ReturnedFileEndsEdit=TRUE"
run mutant saved-upload-also-returns ReturnedFileIsNowhereElse "$CLEARED_FIRST" "$EDIT_KEPT" "$TEXT_SAVED" \
	"UNCHANGED <<hasQuote, editing, composerFile, recordText, carriesText, outcomes>> ==> composerFile' = (r # \"retry\") /\\ UNCHANGED <<hasQuote, editing, recordText, carriesText, outcomes>>"
run mutant unsaved-file-dropped FileNeverLost "$CLEARED_FIRST" "$EDIT_KEPT" "$TEXT_SAVED" \
	"ELSE /\\ composerFile' = TRUE ==> ELSE /\\ composerFile' = FALSE"
run mutant failed-upload-not-kept FileNeverLost "$CLEARED_FIRST" "$EDIT_KEPT" "$TEXT_SAVED" \
	"THEN \"none\" ELSE \"failed\"   \\* ==> THEN \"none\" ELSE \"none\"   \\*"

FAILED=0
for job in "${PIDS[@]}"; do
	wait "$job" || FAILED=1
done
exit $((STATUS | FAILED))
