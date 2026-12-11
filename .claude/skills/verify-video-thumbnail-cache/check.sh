#!/usr/bin/env bash
# Usage: check.sh [--model | --liveness]
#   (none)      drift anchors, then every invariant on the current model: one TLC process per shard, all shards at once.
#   --model     also the 2024 counter-model and one mutant per invariant guard, all at once.
#   --liveness  pendingEntrySettles on the current model and its two mutants (what liveness.sh runs).
# Exit 0 exactly when every result is the recorded one.
set -uo pipefail

TLA_TS="tla-ts@0.0.10"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
MODEL="videoThumbnail"
JOBS="${JOBS:-$(sysctl -n hw.ncpu 2>/dev/null || nproc)}"

case "${1:-}" in
	"") MODE=gate ;;
	--model) MODE=model ;;
	--liveness) MODE=liveness ;;
	*) echo "usage: $0 [--model | --liveness]" >&2; exit 2 ;;
esac

INVARIANTS="oneExtractionPerVideoVersion oldGenerationNeverExtracts oneExtractionAtATime queueNeverStalls failsOnlyOnOwnError loadNeverRejects subscribersNotifiedOnSettle extractsOnlyEligibleVideos shownThumbnailIsOnDisk completedVideoGetsThumbnail extractsOnScreenFirst"
LIVENESS="pendingEntrySettles"
RULES="$INVARIANTS $LIVENESS"

SHARDS=(
	"video/mp4|none"
	"video/mp4|video/webm"
	"none|video/webm"
	"video/webm|video/webm"
)
MUTANT_SHARD_DEFAULT="video/mp4|none"

echo "Tool output: $WORK"

ANCHORS=(
	"app/lib/methods/videoThumbnail.ts|if (entry?.state === 'ready' || entry?.state === 'pending') {"
	"app/lib/methods/videoThumbnail.ts|return Promise.resolve();"
	"app/lib/methods/videoThumbnail.ts|const requestGeneration = cacheGeneration;"
	"app/lib/methods/videoThumbnail.ts|const isCurrentRequest = () => requestGeneration === cacheGeneration;"
	"app/lib/methods/videoThumbnail.ts|export const loadVideoThumbnail = (videoUri: string, isOnScreen: () => boolean = isNotOnScreen): Promise<void> => {"
	"app/lib/methods/videoThumbnail.ts|return resolveThumbnail(videoUri, isCurrentRequest, isOnScreen, entry)"
	"app/lib/methods/videoThumbnail.ts|return entry ?? { state: 'failed', videoVersion: null };"
	"app/lib/methods/videoThumbnail.ts|if (settled && isCurrentRequest()) {"
	"app/lib/methods/videoThumbnail.ts|setEntry(videoUri, settled);"
	"app/lib/methods/videoThumbnail.ts|entries.set(videoUri, { state: 'pending' });"
	"app/lib/methods/videoThumbnail.ts|const notifyListeners = () => listeners.forEach(listener => listener());"
	"app/lib/methods/videoThumbnail.ts|cacheGeneration += 1;"
	"app/lib/methods/videoThumbnail.ts|entries.clear();"
	"app/lib/methods/videoThumbnail.ts|return video.exists ? { size: video.size, modificationTime: video.modificationTime } : null;"
	"app/lib/methods/videoThumbnail.ts|first?.size === second?.size && first?.modificationTime === second?.modificationTime;"
	"app/lib/methods/videoThumbnail.ts|if (previousFailure && isSameVideoVersion(await getVideoVersion(videoUri), previousFailure.videoVersion)) {"
	"app/lib/methods/videoThumbnail.ts|return previousFailure;"
	"app/lib/methods/videoThumbnail.ts|const cached = await FileSystem.getInfoAsync(thumbnailPath);"
	"app/lib/methods/videoThumbnail.ts|if (cached.exists) {"
	"app/lib/methods/videoThumbnail.ts|return { state: 'ready', uri: thumbnailPath };"
	"app/lib/methods/videoThumbnail.ts|return runOnScreenFirst("
	"app/lib/methods/videoThumbnail.ts|() => (isCurrentRequest() ? extractThumbnail(videoUri, thumbnailPath) : Promise.resolve(null)),"
	"app/lib/methods/videoThumbnail.ts|const videoVersion = await getVideoVersion(videoUri);"
	"app/lib/methods/videoThumbnail.ts|return { state: 'failed', videoVersion };"
	"app/lib/methods/videoThumbnail.ts|return entry?.state === 'ready' ? entry.uri : null;"
	"app/lib/methods/videoThumbnail.ts|type TWaitingExtraction = { start: () => void; isOnScreen: () => boolean };"
	"app/lib/methods/videoThumbnail.ts|const waitingExtractions: TWaitingExtraction[] = [];"
	"app/lib/methods/videoThumbnail.ts|let isExtracting = false;"
	"app/lib/methods/videoThumbnail.ts|const isNotOnScreen = () => false;"
	"app/lib/methods/videoThumbnail.ts|for (let index = waitingExtractions.length - 1; index >= 0; index -= 1) {"
	"app/lib/methods/videoThumbnail.ts|if (waitingExtractions[index].isOnScreen()) {"
	"app/lib/methods/videoThumbnail.ts|return waitingExtractions.length - 1;"
	"app/lib/methods/videoThumbnail.ts|const [next] = waitingExtractions.splice(findNextExtractionIndex(), 1);"
	"app/lib/methods/videoThumbnail.ts|isExtracting = !!next;"
	"app/lib/methods/videoThumbnail.ts|next?.start();"
	"app/lib/methods/videoThumbnail.ts|const runOnScreenFirst = <T>(task: () => Promise<T>, isOnScreen: () => boolean): Promise<T> =>"
	"app/lib/methods/videoThumbnail.ts|waitingExtractions.push({"
	"app/lib/methods/videoThumbnail.ts|Promise.resolve().then(task).then(resolve, reject).finally(startNextExtraction);"
	"app/lib/methods/videoThumbnail.ts|if (!isExtracting) {"
	"app/lib/methods/videoThumbnail.ts|startNextExtraction();"
	"app/lib/methods/videoThumbnail.ts|const getVideoThumbnailPath = (videoUri: string) => \`\${videoUri}.thumbnail.jpg\`;"
	"app/lib/methods/videoThumbnail.ts|const { uri } = await getThumbnailAsync(videoUri, { time: 0, quality: THUMBNAIL_QUALITY });"
	"app/lib/methods/videoThumbnail.ts|await FileSystem.moveAsync({ from: uri, to: thumbnailPath });"
	"app/lib/methods/handleMediaDownload.ts|await Encryption.addFileToDecryptFileQueue(messageId, result.uri, encryption, originalChecksum);"
	"app/containers/message/hooks/useVideoThumbnail.ts|const thumbnailUri = useSyncExternalStore(subscribeToVideoThumbnails, () =>"
	"app/containers/message/hooks/useVideoThumbnail.ts|localVideoUri ? getCachedVideoThumbnail(localVideoUri) : null"
	"app/containers/message/hooks/useVideoThumbnail.ts|loadVideoThumbnail(localVideoUri, () => isMessageOnScreen(messageId));"
	"app/containers/message/hooks/useVideoThumbnail.ts|}, [localVideoUri, messageId]);"
	"app/lib/methods/messagesOnScreen.ts|[...onScreenMessageIdsByList].some(onScreenMessageIds => onScreenMessageIds.has(messageId));"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|useEffect(() => trackMessagesOnScreen(onScreenMessageIds), [onScreenMessageIds]);"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|onScreenMessageIds.clear();"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|if (isViewable && item) {"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|onScreenMessageIds.add(item.id);"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|viewabilityConfig: { id: 'messages-on-screen', itemVisiblePercentThreshold: 0 },"
	"app/views/RoomView/List/hooks/useFloatingDate.ts|viewabilityConfig: { id: 'floating-date', itemVisiblePercentThreshold: 0 },"
	"app/views/RoomView/List/components/List.tsx|const [viewabilityConfigCallbackPairs] = useState(() => [...floatingDateViewabilityPairs, messagesOnScreenViewabilityPair]);"
	"app/views/RoomView/List/components/List.tsx|viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}"
	"app/containers/message/components/Attachments/Video.tsx|if (!localUri || !LOCAL_DOCUMENT_DIRECTORY || !localUri.startsWith(LOCAL_DOCUMENT_DIRECTORY)) {"
	"app/containers/message/components/Attachments/Video.tsx|const isPlayable = (file: IAttachment) => !file.video_type || SUPPORTED_TYPES.includes(file.video_type);"
	"app/containers/message/components/Attachments/Video.tsx|return status === 'downloaded' && !encrypted && isPlayable(file) ? localUri : null;"
	"app/containers/message/components/Attachments/Video.tsx|const messageId = useMessageId();"
	"app/containers/message/components/Attachments/Video.tsx|const thumbnailUri = useVideoThumbnail(getThumbnailSource({ status, encrypted, file }), messageId);"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isEncrypted = currentFile.e2e === 'pending';"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|setFileOverrides(prev => ({ ...prev, title_link: uri }));"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (result?.exists && !isEncrypted) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isCached = await checkCache();"
	"app/lib/methods/handleMediaDownload.ts|downloadQueue[downloadKey] = FileSystem.createDownloadResumable(downloadUrl, path, {"
	"app/lib/methods/handleMediaDownload.ts|const file = await getFileInfoAsync(filePath);"
	"app/lib/methods/handleMediaDownload.ts|await FileSystem.deleteAsync(path, { idempotent: true });"
	"app/lib/methods/clearCache.ts|await deleteMediaFiles(server);"
	"app/lib/methods/clearCache.ts|resetVideoThumbnails();"
)

for anchor in "${ANCHORS[@]}"; do
	file="${anchor%%|*}"
	text="${anchor#*|}"
	if ! grep -qF -- "$text" "$REPO_ROOT/$file"; then
		echo "DRIFT $file no longer has: $text"
		STATUS=1
	fi
done

if ! grep -A1 -F "await deleteMediaFiles(server);" "$REPO_ROOT/app/lib/methods/clearCache.ts" | grep -qF "resetVideoThumbnails();"; then
	echo "DRIFT app/lib/methods/clearCache.ts no longer calls resetVideoThumbnails() right after deleteMediaFiles(server)"
	STATUS=1
fi

if ! grep -A1 -F "entries.set(videoUri, entry);" "$REPO_ROOT/app/lib/methods/videoThumbnail.ts" | grep -qF "notifyListeners();"; then
	echo "DRIFT app/lib/methods/videoThumbnail.ts: setEntry no longer notifies listeners right after entries.set"
	STATUS=1
fi


prepare() {
	local dir="$1" shard="$2" exported="$3"
	shift 3
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$MODEL.ts" "$dir/$MODEL.ts" "$shard" "$exported" "$RULES" "$@" <<'PY' || return 3
import sys
source, target, shard, exported, rules = sys.argv[1:6]
edits = sys.argv[6:]
text = open(source).read()
for find, replace in zip(edits[0::2], edits[1::2]):
    if find not in text:
        sys.exit(1)
    text = text.replace(find, replace, 1)
for rule in rules.split():
    if rule in exported.split():
        continue
    if rule == "pendingEntrySettles":
        text = text.replace("/** @leadsTo entrySettled */\nexport const pendingEntrySettles = ", "const pendingEntrySettles = ", 1)
    else:
        text = text.replace(f"export const {rule} = ", f"const {rule} = ", 1)
if shard:
    first, second = shard.split("|")
    if "export const consistentStart = () =>\n" not in text:
        sys.exit(1)
    text = text.replace(
        "export const consistentStart = () =>\n",
        f"export const consistentStart = () =>\n\tvideoType.v1 === '{first}' &&\n\tvideoType.v2 === '{second}' &&\n",
        1,
    )
open(target, "w").write(text)
PY
	echo "$dir" >>"$WORK/jobs"
}

run_jobs() {
	[ -s "$WORK/jobs" ] || return 0
	local job_count workers
	job_count="$(wc -l <"$WORK/jobs" | tr -d ' ')"
	workers=$((JOBS / job_count))
	[ "$workers" -ge 1 ] || workers=1
	xargs -P "$JOBS" -I{} sh -c 'cd "$1" && pnpm dlx "$2" "$3.ts" -workers "$4" >tlc.out 2>&1; echo $? >exit_code' _ {} "$TLA_TS" "$MODEL" "$workers" <"$WORK/jobs"
}

outcome() {
	local dir="$1" rule
	rule="$(sed -n 's/.*Invariant \([A-Za-z]*\) is violated.*/\1/p' "$dir/tlc.out" | head -1)"
	if [ -n "$rule" ]; then
		echo "$rule"
	elif grep -q "Temporal properties were violated\|Temporal property [A-Za-z]* was violated" "$dir/tlc.out"; then
		echo "$LIVENESS"
	elif grep -q "Deadlock reached" "$dir/tlc.out"; then
		echo "deadlock"
	elif [ "$(cat "$dir/exit_code" 2>/dev/null)" = 0 ] && grep -q "Model checking completed. No error has been found." "$dir/tlc.out"; then
		echo "holds"
	else
		echo "error"
	fi
}

distinct_states() {
	sed -n 's/.* \([0-9,]*\) distinct states found, 0 states left on queue.*/\1/p' "$1/tlc.out" | tr -d , | tail -1
}

BOUND_EDITS=()
CURRENT_DIRS=""
current() {
	local exported="$1" shard index=0
	for shard in "${SHARDS[@]}"; do
		index=$((index + 1))
		if ! prepare "$WORK/current-$index" "$shard" "$exported" "${BOUND_EDITS[@]+"${BOUND_EDITS[@]}"}"; then
			echo "STALE   current code: a shard or bound edit text is gone from the model"
			STATUS=1
			return 1
		fi
		CURRENT_DIRS="$CURRENT_DIRS $WORK/current-$index"
	done
}

report_current() {
	local label="$1" dir found total=0 failed=0 index=0
	for dir in $CURRENT_DIRS; do
		found="$(outcome "$dir")"
		if [ "$found" = holds ]; then
			total=$((total + $(distinct_states "$dir")))
		else
			failed=1
			echo "FAIL  current code: $found in shard ${SHARDS[$index]} (see $dir/tlc.out)"
		fi
		index=$((index + 1))
	done
	if [ $index != ${#SHARDS[@]} ]; then
		failed=1
		echo "FAIL  current code: $index of ${#SHARDS[@]} shards checked"
	fi
	if [ $failed = 0 ]; then
		echo "PASS  current code: $label holds ($total distinct states in ${#SHARDS[@]} shards)"
	else
		STATUS=1
	fi
}

EXPECTED=()
expect_broken() {
	local label="$1" rule="$2" shard="$3"
	shift 3
	local dir="$WORK/$label-$rule"
	prepare "$dir" "$shard" "$rule" "${BOUND_EDITS[@]+"${BOUND_EDITS[@]}"}" "$@"
	case $? in
		0) EXPECTED+=("$label|$rule|$dir") ;;
		3) echo "STALE   $label: a mutated text is gone from the model"; STATUS=1 ;;
		*) STATUS=1 ;;
	esac
}

mutant() {
	local label="$1" rule="$2"
	shift 2
	case " $SELECTED " in *" $rule "*) ;; *) return ;; esac
	expect_broken "mutant $label" "$rule" "${MUTANT_SHARD:-$MUTANT_SHARD_DEFAULT}" "$@"
}

report_expected() {
	local entry label rule dir found
	for entry in "${EXPECTED[@]+"${EXPECTED[@]}"}"; do
		label="${entry%%|*}"
		rule="${entry#*|}"
		dir="${rule#*|}"
		rule="${rule%%|*}"
		found="$(outcome "$dir")"
		if [ "$found" = "$rule" ]; then
			echo "CAUGHT  $label: $rule"
		elif [ "$found" = deadlock ]; then
			echo "DEADLOCK $label: TLC reached a deadlock before $rule could fail"
			STATUS=1
		elif [ "$found" = holds ]; then
			echo "MISSED  $label: $rule still holds"
			STATUS=1
		else
			echo "ERROR $label: the model did not check (see $dir/tlc.out)"
			STATUS=1
		fi
	done
}

case $MODE in
	gate | model)
		current "$INVARIANTS"
		SELECTED="$INVARIANTS"
		;;
	liveness)
		BOUND_EDITS=("const MAX_EFFECTS = 3;" "const MAX_EFFECTS = 2;")
		current "$LIVENESS"
		SELECTED="$LIVENESS"
		;;
esac

if [ "$MODE" = model ]; then
	for rule in oneExtractionPerVideoVersion oneExtractionAtATime extractsOnlyEligibleVideos; do
		expect_broken "2024 Video.tsx (getThumbnailAsync on every mount, no cache)" "$rule" "$MUTANT_SHARD_DEFAULT" \
			"const CODE_2024: number = 0;" "const CODE_2024: number = 1;"
	done
fi

if [ "$MODE" != gate ]; then
mutant no-shared-request oneExtractionPerVideoVersion \
	"if (entries[v] === 'ready' || entries[v] === 'pending') {" "if (entries[v] === 'ready') {"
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
	"	const newestOnScreen = waitingExtractions.toReversed().findIndex(r => isOnScreen(r));
	return newestOnScreen === -1 ? waitingExtractions.length - 1 : waitingExtractions.length - 1 - newestOnScreen;" "	return waitingExtractions.length - 1;"
mutant hook-omits-on-screen extractsOnScreenFirst \
	"const isOnScreen = (r: Request) => messageOnScreen[videoOf(r)];" "const isOnScreen = (r: Request) => false;"
mutant on-screen-read-when-queued extractsOnScreenFirst \
	"let messageOnScreen: Record<Video, boolean> = { v1: false, v2: false };
" "let messageOnScreen: Record<Video, boolean> = { v1: false, v2: false };
let onScreenWhenQueued: Record<Request, boolean> = { v1x: false, v1y: false, v2x: false, v2y: false };
" \
	"const isOnScreen = (r: Request) => messageOnScreen[videoOf(r)];" "const isOnScreen = (r: Request) => onScreenWhenQueued[r];" \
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
	"underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "underDocumentDirectory[v] && !encrypted[v] && isPlayable(v);"
mutant source-ignores-encryption extractsOnlyEligibleVideos \
	"underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "underDocumentDirectory[v] && status[v] === 'downloaded' && isPlayable(v);"
mutant source-ignores-document-directory extractsOnlyEligibleVideos \
	"underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);"
MUTANT_SHARD="video/mp4|video/webm" mutant source-ignores-type extractsOnlyEligibleVideos \
	"underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v];"
mutant no-exists-check shownThumbnailIsOnDisk \
	"	if (outcome === 'exists' && !thumbnailOnDisk[videoOf(r)]) return;
" ""
fi

run_jobs
if [ "$MODE" = liveness ]; then report_current "$LIVENESS"; else report_current "every invariant"; fi
report_expected

exit $STATUS
