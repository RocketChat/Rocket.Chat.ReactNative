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

OPEN_RULE="ThreadCopyFollowsRoomCopy"
OPEN_REPLAYS='{"split-request-fails": "Received: \"error\"", "split-during-encryption": "Received: \"temp\""}'

echo "Tool output: $WORK"

ANCHORS=(
	"app/sagas/resendMessages.ts|yield takeLeading(canStartResending, handleReconnection);"
	"app/sagas/resendMessages.ts|yield* call(waitForSendsInFlight);"
	"app/sagas/resendMessages.ts|while (delivery?.outcome === 'rate-limited') {"
	"app/sagas/resendMessages.ts|if (delivery?.outcome === 'unanswered' || delivery?.outcome === 'unconfirmed') {"
	"app/sagas/resendMessages.ts|const keysReady = yield* actionChannel(areKeysReady, buffers.sliding<Action>(1));"
	"app/sagas/resendMessages.ts|while (isConnectionAnswering && (yield* flush(keysReady)).length > 0);"
	"app/sagas/resendMessages.ts|interrupted: take([METEOR.REQUEST, METEOR.DISCONNECT, LOGOUT, DELETE_ACCOUNT])"
	"app/lib/methods/messageDelivery.ts|export const waitForSendsInFlight = () => Promise.allSettled([...sendsInFlight.values()]);"
	"app/lib/methods/messageDelivery.ts|if (!isCurrentWorkspace(session) || !isSameUser(session) || (isAutomatic && !isLoginReady())) {"
	"app/lib/methods/messageDelivery.ts|const delivery = await requestDelivery(() => sdk.post('chat.sendMessage', { message }), saveLateDelivery);"
	"app/lib/methods/messageDelivery.ts|return delivery.outcome === 'refused' && isCurrentWorkspace(session) ? confirmRefusal(message._id) : delivery;"
	"app/lib/methods/messageDelivery.ts|if (record.status === messagesStatus.SENT) {"
	"app/lib/methods/messageDelivery.ts|m.resendOnReconnect = resendOnReconnect && m.status !== messagesStatus.SENT;"
	"app/lib/methods/messageDelivery.ts|updates.push(threadCopy.prepareUpdate(m => applySendResult(m, status, serverMessage)));"
	"app/lib/methods/messageDelivery.ts|return !isAutomatic;"
	"app/lib/methods/messageDelivery.ts|return wasWaiting;"
	"app/lib/methods/resendStoredMessage.ts|.query(Q.where('resend_on_reconnect', true), Q.sortBy('ts', Q.asc))"
	"app/lib/methods/resendStoredMessage.ts|if (!stored || (isAutomatic && !(stored.isWaiting && stored.authorId === getCurrentUserId()))) {"
	"app/lib/methods/resendStoredMessage.ts|const message = await settleInTime(Encryption.encryptMessage(stored.message), undefined);"
	"app/lib/methods/resendStoredMessage.ts|return save({ outcome: wasLoginReady ? 'held' : 'not-attempted' });"
	"app/lib/methods/resendStoredMessage.ts|return unsentIn.includes(stored.table) ? save(await deliverMessage({ message, session, isAutomatic })) : null;"
	"app/lib/methods/resendStoredMessage.ts|if (isSendInFlight(messageId)) {"
	"app/lib/methods/sendMessage.ts|const resendOnReconnect = !!message || !wasLoginReady;"
	"app/lib/methods/sendMessage.ts|const type = message ? (message.t as MessageType) : E2E_MESSAGE_TYPE;"
	"app/containers/MessageErrorActions.tsx|if (message.status === messagesStatus.SENT || isSendInFlight(message.id)) {"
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
	local model="$1" run="$2" rules="$3"
	shift 3
	local dir="$WORK/$model-$run"
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$model.tla" "$dir/$model.tla" "$@" <<'PY' || return 3
import re
import sys
source, target = sys.argv[1:3]
text = open(source).read()
for switch in sys.argv[3:]:
    name, value = switch.split("=")
    text, count = re.subn(rf"(?m)^{name} == (TRUE|FALSE)\b", f"{name} == {value}", text)
    if count != 1:
        sys.exit(1)
open(target, "w").write(text)
PY
	printf 'SPECIFICATION Spec\nINVARIANTS %s\n' "$rules" >"$dir/$model.cfg"
	(cd "$dir" && everystate -json -workers auto "$model.tla" >checker.out 2>&1)
	local code=$? result
	result="$(tail -1 "$dir/checker.out")"
	case $code in
		0) echo "holds $(node -p 'JSON.parse(process.argv[1]).distinct' "$result")" ;;
		12) echo "breaks $(node -p 'JSON.parse(process.argv[1]).name' "$result")" ;;
		*)
			echo "ERROR   $model $run: the model did not check (see $dir/checker.out)" >&2
			return 2
			;;
	esac
}

current() {
	local model="$1" rules out
	rules="$(sed -n 's/^INVARIANTS //p' "$SKILL_DIR/model/$model.cfg")"
	out="$(variant "$model" current "$rules")" || return 1
	case $out in
		holds*) echo "PASS    $model, current code: every rule holds (${out#holds } distinct states)" ;;
		*)
			echo "FAIL    $model, current code: $out (see $WORK/$model-current/checker.out)"
			return 1
			;;
	esac
}

open_finding() {
	local out
	out="$(variant ReplyCopies open "$OPEN_RULE")" || return 1
	if [ "$out" = "breaks $OPEN_RULE" ]; then
		echo "OPEN    ReplyCopies, current code: $OPEN_RULE breaks, as recorded"
	else
		echo "CHANGED ReplyCopies, current code: $OPEN_RULE $out: update the open finding"
		return 1
	fi
	out="$(variant ReplyCopies open-fixed "$OPEN_RULE $(sed -n 's/^INVARIANTS //p' "$SKILL_DIR/model/ReplyCopies.cfg")" SentRoomCopySettlesThread=TRUE)" || return 1
	case $out in
		holds*) echo "HOLDS   ReplyCopies, open finding fixed: every rule (${out#holds } distinct states)" ;;
		*)
			echo "FAIL    ReplyCopies, open finding fixed: $out"
			return 1
			;;
	esac
}

mutant() {
	local model="$1" label="$2" rule="$3" out
	shift 3
	out="$(variant "$model" "$label" "$rule" "$@")"
	case $? in
		0) ;;
		3)
			echo "STALE   mutant $label: a switch is gone from the model"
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

conformance() {
	local dir="$1" model="$2" failed=0 trace name
	mkdir -p "$dir/$model"
	cp "$SKILL_DIR/model/$model.tla" "$dir/$model/"
	printf 'SPECIFICATION Spec\n' >"$dir/$model/$model.cfg"
	shift 2
	for name in "$@"; do
		trace="$dir/$name.jsonl"
		if [ ! -f "$trace" ]; then
			echo "FAIL    conformance $name: no recorded run (see $dir/jest.log)"
			failed=1
		elif (cd "$dir/$model" && everystate conform -hidden 5 -trace "$trace" "$model.tla" >"$dir/$name.out" 2>&1); then
			echo "CONFORMS $name"
		else
			echo "FAIL    conformance $name: the real code left the model (see $dir/$name.out)"
			failed=1
		fi
	done
	return $failed
}

real_code() {
	local dir="$WORK/real-code" failed=0
	mkdir -p "$dir"
	(cd "$REPO_ROOT" && VERIFY_TRACE_DIR="$dir" node_modules/.bin/jest -c "$SKILL_DIR/harness/jest.config.js" --ci --json --outputFile="$dir/jest.json" >"$dir/jest.log" 2>&1)
	node -e '
		const tests = require(process.argv[1]).testResults.flatMap(file => file.assertionResults);
		const open = JSON.parse(process.argv[2]);
		const isReplay = test => test.ancestorTitles[0] === "replays";
		const slug = test => test.title.split(":")[0];
		const messages = test => test.failureMessages.join("\n").replace(/\u001b\[[0-9;]*m/g, "");
		let failed = tests.length === 0 || Object.keys(open).some(name => !tests.some(test => slug(test) === name));
		for (const test of tests) {
			const isPassed = test.status === "passed";
			const recorded = isReplay(test) ? open[slug(test)] : undefined;
			const isAsExpected = recorded ? !isPassed && messages(test).includes(recorded) : isPassed;
			failed ||= !isAsExpected;
			if (isReplay(test) || !isPassed) {
				const label = recorded ? (isAsExpected ? "OPEN    " : "CHANGED ") : isPassed ? "PASS    " : "FAIL    ";
				console.log(`${label}real code: ${test.title}`);
			}
		}
		process.exit(failed ? 1 : 0);
	' "$dir/jest.json" "$OPEN_REPLAYS" || {
		echo "        (see $dir/jest.log)"
		failed=1
	}
	conformance "$dir" ResendQueue queue-sent queue-resent-in-order queue-stops-unanswered queue-rate-limited || failed=1
	conformance "$dir" ReplyCopies reply-sent reply-resent reply-late-answer reply-split reply-logout || failed=1
	return $failed
}

PIDS=()
run() {
	"$@" &
	PIDS+=($!)
}

run real_code
run current ResendQueue
run current ReplyCopies
run open_finding
run mutant ResendQueue keys-restart-and-grace QueueSendsOneAtATime KeysRestartTheRun=TRUE WaitEndsAfterGrace=TRUE
run mutant ResendQueue grace OlderSendEndsFirst WaitEndsAfterGrace=TRUE
run mutant ResendQueue no-login-check WaitingMessageKeepsItsPlace LoginCheckedBeforePost=FALSE
run mutant ResendQueue rate-limit-drops WaitingMessageKeepsItsPlace RateLimitKeepsPlace=FALSE
run mutant ResendQueue login-read-late WaitingMessageKeepsItsPlace LoginReadBeforeEncryption=FALSE
run mutant ResendQueue no-limit SilentSendIsGivenUp SilentStepsGivenUp=FALSE
run mutant ReplyCopies held-as-plain HeldMessageNeverPlain HeldReplyMarkedEncrypted=FALSE
run mutant ReplyCopies queue-posts-after-logout QueuePostsOnlyAsAuthor LoginCheckedBeforePost=FALSE UserCheckedBeforePost=FALSE
run mutant ReplyCopies send-posts-as-next-user SendPostsOnlyAsAuthor UserCheckedBeforePost=FALSE
run mutant ReplyCopies queue-posts-as-next-user QueuePostsOnlyAsAuthor AuthorCheckedByQueue=FALSE
run mutant ReplyCopies any-copy-is-enough DeletedMessageNotPosted ReadCopyMustRemain=FALSE
run mutant ReplyCopies delete-ignores-send NothingDeletedWhileSending DeleteWaitsForSend=FALSE
run mutant ReplyCopies late-answer-dropped SentAnswerIsKept LateSentAnswerSaved=FALSE

FAILED=0
for job in "${PIDS[@]}"; do
	wait "$job" || FAILED=1
done
exit $((STATUS | FAILED))
