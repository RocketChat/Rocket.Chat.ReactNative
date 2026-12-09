#!/usr/bin/env bash
set -uo pipefail

TLA_TS="tla-ts@0.0.10"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
MODEL="videoThumbnail"
WORKERS="${WORKERS:-auto}"
SELECTED=" $* "

RULES="oneExtractionPerVideoVersion oldGenerationNeverExtracts oneExtractionAtATime queueNeverStalls failsOnlyOnOwnError loadNeverRejects subscribersNotifiedOnSettle extractsOnlyEligibleVideos shownThumbnailIsOnDisk loadRetriesDeletedFrame readyOnlyOnFrameOnDisk copySkipsDeletedFrame placeKeepsCachedCopy completedVideoGetsThumbnail extractsOnScreenFirst uploadWaitsForPendingFrame pendingEntrySettles uploadNeverHangs"

echo "Tool output: $WORK"

source "$SKILL_DIR/anchors.sh"
source "$SKILL_DIR/tlc.sh"
check_anchors

variant() {
	local run="$1" only="$2"
	shift 2
	local dir="$WORK/$run"
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$MODEL.ts" "$dir/$MODEL.ts" "$only" "$RULES" "$@" <<'PY' || return 3
import sys
source, target, only, rules = sys.argv[1:5]
edits = sys.argv[5:]
text = open(source).read()
for find, replace in zip(edits[0::2], edits[1::2]):
    if find not in text:
        sys.exit(1)
    text = text.replace(find, replace, 1)
for rule in rules.split():
    if rule == only:
        continue
    if rule == "pendingEntrySettles":
        text = text.replace("/** @leadsTo entrySettled */\nexport const pendingEntrySettles = ", "const pendingEntrySettles = ", 1)
    elif rule == "uploadNeverHangs":
        text = text.replace("/** @leadsTo uploadDone */\nexport const uploadNeverHangs = ", "const uploadNeverHangs = ", 1)
    else:
        text = text.replace(f"export const {rule} = ", f"const {rule} = ", 1)
open(target, "w").write(text)
PY
	run_tlc "$dir" "$WORKERS" 2>/dev/null
	local code=$?
	if grep -q "Invariant [A-Za-z]* is violated\|Temporal property [A-Za-z]* was violated" "$dir/tlc.out"; then
		echo "$only"
	elif grep -q "Deadlock reached" "$dir/tlc.out"; then
		echo "deadlock"
	elif [ $code -eq 124 ]; then
		echo "TIMEOUT $run: stopped at ${LIMIT:-58}s before TLC finished (see $dir/tlc.out)" >&2
		return 2
	elif [ $code -ne 0 ] || ! grep -q "Model checking completed. No error has been found." "$dir/tlc.out"; then
		echo "ERROR $run: the model did not check (see $dir/tlc.out)" >&2
		return 2
	fi
}

broken() {
	local run="$1"
	shift
	local found="" rule out
	for rule in ${CHECKED_RULES:-$RULES}; do
		out="$(variant "$run-$rule" "$rule" "$@")" || return $?
		if [ -n "$out" ]; then found="$found $out"; fi
	done
	echo "${found# }"
}

selected() {
	[ "$SELECTED" = "  " ] || [[ "$SELECTED" == *" $1 "* ]]
}

expect() {
	local label="$1" recorded="$2"
	shift 2
	selected "$1" || return 0
	local found
	found="$(broken "$@")"
	case $? in
		0) ;;
		3) echo "STALE $label: a mutated text is gone from the model"; STATUS=1; return ;;
		*) STATUS=1; return ;;
	esac
	if [ "$found" = "$recorded" ]; then
		if [ -z "$found" ]; then
			echo "PASS  $label: every rule holds"
		else
			echo "KNOWN $label: breaks $found"
		fi
	else
		echo "FAIL  $label: breaks '${found:-nothing}', recorded '${recorded:-nothing}'"
		STATUS=1
	fi
}

mutant() {
	local label="$1" rule="$2"
	shift 2
	selected "$label" || return 0
	local out
	out="$(variant "mutant-$label" "$rule" "$@")"
	case $? in
		0) ;;
		3) echo "STALE   mutant $label: a mutated text is gone from the model"; STATUS=1; return ;;
		*) STATUS=1; return ;;
	esac
	if [ "$out" = "$rule" ]; then
		echo "CAUGHT  mutant $label: $rule"
	elif [ "$out" = "deadlock" ]; then
		echo "DEADLOCK mutant $label: TLC reached a deadlock before $rule could fail"
		STATUS=1
	else
		echo "MISSED  mutant $label: $rule still holds"
		STATUS=1
	fi
}

expect "current code" "" current
CHECKED_RULES="extractsOnScreenFirst" expect "current code at four effect runs" "" \
	current4 "const MAX_EFFECTS = 3;" "const MAX_EFFECTS = 4;"
CODE_2024_RULES="oneExtractionPerVideoVersion oneExtractionAtATime extractsOnlyEligibleVideos"
CHECKED_RULES="$CODE_2024_RULES" expect "2024 Video.tsx (getThumbnailAsync on every mount, no cache)" \
	"$CODE_2024_RULES" \
	v2024 "const CODE_2024: number = 0;" "const CODE_2024: number = 1;"

mutant no-shared-request oneExtractionPerVideoVersion \
	"	if (entries[v] === 'pending') {
		joinPendingRequest(v, from);
		awaitedBy(from, pendingRequest(v));
		return;
	}
" ""
mutant joiner-check-ignored extractsOnScreenFirst \
	"const MAX_EFFECTS = 3;" "const MAX_EFFECTS = 4;" \
	"	if (from !== 'message') {
		joinedShownFirst[r] = true;
	}
" ""
mutant upload-skips-pending-frame uploadWaitsForPendingFrame \
	"		awaitedBy(from, pendingRequest(v));" "		awaitedBy(from, 'none');"
mutant upload-waits-for-ready-frame uploadNeverHangs \
	"	if (uploadWaitsOn === r) {
		uploadGoesOn();" "	if (uploadWaitsOn !== 'none' && entries.v1 === 'ready') {
		uploadGoesOn();"
mutant retries-unchanged-file oneExtractionPerVideoVersion \
	"} else if (isSameVideoVersion(getVideoVersion(videoOf(r)), previousFailure[r])) {" "} else if (false) {"
mutant failure-recorded-without-version oneExtractionPerVideoVersion \
	"		ownError[r] = true;
		settleRequest(r, 'failed', extractionVideoVersion[r]);" "		ownError[r] = true;
		settleRequest(r, 'failed', 'null');"
mutant version-read-after-failure completedVideoGetsThumbnail \
	"		ownError[r] = true;
		settleRequest(r, 'failed', extractionVideoVersion[r]);" "		ownError[r] = true;
		settleRequest(r, 'failed', getVideoVersion(videoOf(r)));"
mutant pre-queue-version-recorded oneExtractionPerVideoVersion \
	"	stage[r] = entries[v] === 'failed' ? 'versionCheck' : 'diskCheck';" "	stage[r] = 'versionCheck';" \
	"		ownError[r] = true;
		settleRequest(r, 'failed', extractionVideoVersion[r]);" "		ownError[r] = true;
		settleRequest(r, 'failed', requestVideoVersion[r]);"
mutant outer-catch-records-null oneExtractionPerVideoVersion \
	"const outerCatchFailureVersion = (r: Request): VideoVersion => (previousFailure[r] === 'noFailure' ? 'null' : previousFailure[r]);" "const outerCatchFailureVersion = (r: Request): VideoVersion => 'null';"
mutant size-only-comparison completedVideoGetsThumbnail \
	"const isSameVideoVersion = (first: VideoVersion, second: PreviousFailure) => first === second;" "const isSameVideoVersion = (first: VideoVersion, second: PreviousFailure) =>
	(first === 'encrypted' ? 'complete' : first) === (second === 'encrypted' ? 'complete' : second);"
mutant failure-never-retried completedVideoGetsThumbnail \
	"	previousFailure[r] = entries[v] === 'failed' ? failedVideoVersion[v] : 'noFailure';
" "	previousFailure[r] = entries[v] === 'failed' ? failedVideoVersion[v] : 'noFailure';
	if (previousFailure[r] !== 'noFailure') {
		previousFailure[r] = 'noFailure';
		requestGeneration[r] = 0;
		return;
	}
"
mutant no-reset-call shownThumbnailIsOnDisk \
	"	resetVideoThumbnails();
};" "};"
mutant no-generation-check completedVideoGetsThumbnail \
	"} else if (outcome !== 'skipped' && isCurrentRequest(r)) {" "} else if (outcome !== 'skipped') {"
mutant no-generation-check-in-queue oldGenerationNeverExtracts \
	"	if (!isCurrentRequest(r)) {
		settleRequest(r, 'skipped', 'null');
		startNextExtraction();
	} else if (outcome === 'rejects') {" "	if (outcome === 'rejects') {"
mutant no-serial-queue oneExtractionAtATime \
	"	if (!isExtracting) {" "	if (true) {"
mutant ignores-on-screen extractsOnScreenFirst \
	"	const newestOnScreen = waitingExtractions.toReversed().findIndex(r => isAnyRequesterOnScreen(r));
	return newestOnScreen === -1 ? waitingExtractions.length - 1 : waitingExtractions.length - 1 - newestOnScreen;" "	return waitingExtractions.length - 1;"
mutant hook-omits-on-screen extractsOnScreenFirst \
	"const isOnScreen = (r: Request) => (requester[r] === 'message' ? messageOnScreen[videoOf(r)] : isShownFirst());" "const isOnScreen = (r: Request) => (requester[r] === 'message' ? false : isShownFirst());"
mutant upload-off-screen-default extractsOnScreenFirst \
	"const isOnScreen = (r: Request) => (requester[r] === 'message' ? messageOnScreen[videoOf(r)] : isShownFirst());" "const isOnScreen = (r: Request) =>
	requester[r] === 'message' ? messageOnScreen[videoOf(r)] : requester[r] === 'upload' ? false : isShownFirst();"
mutant composer-off-screen-default extractsOnScreenFirst \
	"const isOnScreen = (r: Request) => (requester[r] === 'message' ? messageOnScreen[videoOf(r)] : isShownFirst());" "const isOnScreen = (r: Request) =>
	requester[r] === 'message' ? messageOnScreen[videoOf(r)] : requester[r] === 'composer' ? false : isShownFirst();"
mutant upload-ignores-type extractsOnlyEligibleVideos \
	"	if (!isPlayableVideoType('v1')) return;
	uploadRequested = true;" "	uploadRequested = true;"
mutant composer-ignores-type extractsOnlyEligibleVideos \
	"	if (!isPlayableVideoType('v1')) return;
	composerRequested = true;" "	composerRequested = true;"
mutant on-screen-read-when-queued extractsOnScreenFirst \
	"let messageOnScreen: Record<Video, boolean> = { v1: false, v2: false };
" "let messageOnScreen: Record<Video, boolean> = { v1: false, v2: false };
let onScreenWhenQueued: Record<Request, boolean> = { v1x: false, v1y: false, v2x: false, v2y: false };
" \
	"const isOnScreen = (r: Request) => (requester[r] === 'message' ? messageOnScreen[videoOf(r)] : isShownFirst());" "const isOnScreen = (r: Request) => (requester[r] === 'message' ? onScreenWhenQueued[r] : isShownFirst());" \
	"	stage[r] = 'queued';
	waitingExtractions.push(r);" "	stage[r] = 'queued';
	onScreenWhenQueued[r] = messageOnScreen[videoOf(r)];
	waitingExtractions.push(r);"
mutant no-next-after-extraction queueNeverStalls \
	"	}
	startNextExtraction();
};" "	}
};" \
	"		settleRequest(r, 'skipped', 'null');
		startNextExtraction();" "		settleRequest(r, 'skipped', 'null');" \
	"		failOnOwnReadError(r);
		startNextExtraction();" "		failOnOwnReadError(r);"
mutant extracting-flag-never-reset queueNeverStalls \
	"	isExtracting = hasNext;" "	isExtracting = isExtracting || hasNext;"
mutant rejection-never-settles pendingEntrySettles \
	"		failOnOwnReadError(r);
		startNextExtraction();" "		settleRequest(r, 'skipped', 'null');
		startNextExtraction();"
mutant no-failure-handler-rejects loadNeverRejects \
	"	settleRequest(r, 'failed', outerCatchFailureVersion(r));
};" "	settleRequest(r, 'rejected', 'null');
};"
mutant no-failure-handler-hangs pendingEntrySettles \
	"	settleRequest(r, 'failed', outerCatchFailureVersion(r));
};" "	settleRequest(r, 'rejected', 'null');
};"
mutant settle-without-notify subscribersNotifiedOnSettle \
	"	subscribersSeeReady[v] = entry === 'ready';
" ""
mutant source-ignores-download-status extractsOnlyEligibleVideos \
	"localTitleLink[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "localTitleLink[v] && !encrypted[v] && isPlayable(v);"
mutant source-ignores-encryption extractsOnlyEligibleVideos \
	"localTitleLink[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "localTitleLink[v] && status[v] === 'downloaded' && isPlayable(v);"
mutant source-ignores-local-file extractsOnlyEligibleVideos \
	"localTitleLink[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);"
mutant source-ignores-type extractsOnlyEligibleVideos \
	"localTitleLink[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "localTitleLink[v] && status[v] === 'downloaded' && !encrypted[v];"
mutant no-exists-check shownThumbnailIsOnDisk \
	"	if (outcome === 'exists' && !thumbnailOnDisk[videoOf(r)]) return;
" ""
mutant no-frame-file-check loadRetriesDeletedFrame \
	"	if (entries[v] === 'ready' && isFrameOnDisk(v)) {" "	if (entries[v] === 'ready' && frameAssumedOnDisk()) {" \
	"const loadVideoThumbnail = (v: Video, from: Requester) => {" "const frameAssumedOnDisk = (): boolean => true;

const loadVideoThumbnail = (v: Video, from: Requester) => {"
mutant deleted-frame-replaced-silently subscribersNotifiedOnSettle \
	"	if (entries[v] === 'ready') {
		setEntry(v, 'pending');
	} else {
		entries[v] = 'pending';
	}" "	entries[v] = 'pending';"
mutant catch-restores-deleted-frame readyOnlyOnFrameOnDisk \
	"let messageOnScreen: Record<Video, boolean> = { v1: false, v2: false };
" "let messageOnScreen: Record<Video, boolean> = { v1: false, v2: false };
let startedFromReady: Record<Request, boolean> = { v1x: false, v1y: false, v2x: false, v2y: false };
" \
	"	requester[r] = from;
	requestGeneration[r] = cacheGeneration;" "	requester[r] = from;
	startedFromReady[r] = entries[v] === 'ready';
	requestGeneration[r] = cacheGeneration;" \
	"	owedCompleteFileThumbnail[videoOf(r)] = false;
	settleRequest(r, 'failed', outerCatchFailureVersion(r));" "	owedCompleteFileThumbnail[videoOf(r)] = false;
	settleRequest(r, startedFromReady[r] ? 'ready' : 'failed', outerCatchFailureVersion(r));"
mutant copy-skips-frame-check copySkipsDeletedFrame \
	"	if (entries.v1 !== 'ready' || !isFrameOnDisk('v1') || entries.v2 !== 'none') {" "	if (entries.v1 !== 'ready' || entries.v2 !== 'none') {"
mutant copy-error-uncaught placeKeepsCachedCopy \
	"const COPY_ERROR_CAUGHT = true;" "const COPY_ERROR_CAUGHT = false;"

exit $STATUS
