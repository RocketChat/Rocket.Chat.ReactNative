#!/usr/bin/env bash
set -uo pipefail

TLA_TS="tla-ts@0.0.10"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
MODEL="videoThumbnail"
MODE="${1:-gate}"
JOBS="${JOBS:-$(sysctl -n hw.ncpu 2>/dev/null || nproc)}"

INVARIANTS="oneExtractionPerVideoVersion oldGenerationNeverExtracts oneExtractionAtATime queueNeverStalls failsOnlyOnOwnError loadNeverRejects subscribersNotifiedOnSettle extractsOnlyEligibleVideos shownThumbnailIsOnDisk completedVideoGetsThumbnail extractsOnScreenFirst"
LIVENESS="pendingEntrySettles"
LIVENESS_BOUNDS=(
	"const MAX_EFFECTS = 3;" "const MAX_EFFECTS = 2;"
	"export const pendingEntrySettles = (v: Video) => entries[v] === 'pending';" "export const pendingEntrySettles = (v: Video) => v === 'v1' && entries[v] === 'pending';"
)

case "$MODE" in
	gate | --model | --liveness) ;;
	*) echo "usage: check.sh [--model | --liveness]" >&2; exit 2 ;;
esac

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
	"app/views/RoomView/List/components/List.tsx|const [viewabilityConfigCallbackPairs] = useState(() => [...floatingDateViewabilityPairs, messagesOnScreenViewabilityPair]);"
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


variant() {
	local run="$1" checked="$2" workers="$3"
	shift 3
	local dir="$WORK/$run"
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$MODEL.ts" "$dir/$MODEL.ts" "$checked" "$INVARIANTS $LIVENESS" "$@" <<'PY' || return 3
import sys
source, target, checked, rules = sys.argv[1:5]
edits = sys.argv[5:]
text = open(source).read()
for find, replace in zip(edits[0::2], edits[1::2]):
    if find not in text:
        sys.exit(1)
    text = text.replace(find, replace, 1)
for rule in rules.split():
    if rule in checked.split():
        continue
    if rule == "pendingEntrySettles":
        text = text.replace("/** @leadsTo entrySettled */\nexport const pendingEntrySettles = ", "const pendingEntrySettles = ", 1)
    else:
        text = text.replace(f"export const {rule} = ", f"const {rule} = ", 1)
open(target, "w").write(text)
PY
	(cd "$dir" && pnpm dlx "$TLA_TS" "$MODEL.ts" -workers "$workers" >tlc.out 2>&1)
	local code=$?
	local violated
	violated="$(sed -nE 's/.*Invariant ([A-Za-z]+) is violated.*/\1/p' "$dir/tlc.out" | head -1)"
	if [ -n "$violated" ]; then
		echo "$violated"
	elif grep -q "Temporal propert.* violated" "$dir/tlc.out"; then
		echo "$checked"
	elif grep -q "Deadlock reached" "$dir/tlc.out"; then
		echo "deadlock"
	elif [ $code -ne 0 ] || ! grep -q "Model checking completed. No error has been found." "$dir/tlc.out"; then
		echo "ERROR $run: the model did not check (see $dir/tlc.out)" >&2
		return 2
	fi
}

report() {
	local file="$1"
	cat "$file"
	if grep -qv "^PASS\|^KNOWN\|^CAUGHT" "$file"; then STATUS=1; fi
}

JOB_COUNT=0
RUNNING_PIDS=()
spawn() {
	if [ "${#RUNNING_PIDS[@]}" -ge "$JOBS" ]; then
		wait "${RUNNING_PIDS[0]}"
		RUNNING_PIDS=("${RUNNING_PIDS[@]:1}")
	fi
	JOB_COUNT=$((JOB_COUNT + 1))
	"$@" >"$WORK/result-$(printf %03d "$JOB_COUNT")" 2>&1 &
	RUNNING_PIDS+=("$!")
}

collect() {
	wait
	local file
	for file in "$WORK"/result-*; do
		[ -e "$file" ] && report "$file"
	done
}

current_code() {
	local out
	out="$(variant current "$INVARIANTS" auto)"
	case $? in
		0) ;;
		3) echo "STALE current code: a mutated text is gone from the model"; return ;;
		*) echo "ERROR current code"; return ;;
	esac
	if [ -z "$out" ]; then echo "PASS  current code: every rule holds"; else echo "FAIL  current code: breaks $out"; fi
}

current_code_liveness() {
	local out
	out="$(variant current-liveness "$LIVENESS" 4 "${LIVENESS_BOUNDS[@]}")"
	case $? in
		0) ;;
		3) echo "STALE current code liveness: a mutated text is gone from the model"; return ;;
		*) echo "ERROR current code liveness"; return ;;
	esac
	if [ -z "$out" ]; then echo "PASS  current code: $LIVENESS holds"; else echo "FAIL  current code: breaks $out"; fi
}

counter_2024() {
	local rule="$1" out
	out="$(variant "v2024-$rule" "$rule" 1 "const CODE_2024: number = 0;" "const CODE_2024: number = 1;")"
	case $? in
		0) ;;
		3) echo "STALE 2024 Video.tsx: a mutated text is gone from the model"; return ;;
		*) echo "ERROR 2024 Video.tsx $rule"; return ;;
	esac
	if [ "$out" = "$rule" ]; then
		echo "KNOWN 2024 Video.tsx (getThumbnailAsync on every mount, no cache): breaks $rule"
	else
		echo "FAIL  2024 Video.tsx: $rule ${out:-holds}, recorded broken"
	fi
}

run_mutant() {
	local label="$1" rule="$2" workers=1
	shift 2
	if [ "$rule" = "$LIVENESS" ]; then
		set -- "$@" "${LIVENESS_BOUNDS[@]}"
		workers=4
	fi
	local out
	out="$(variant "mutant-$label" "$rule" "$workers" "$@")"
	case $? in
		0) ;;
		3) echo "STALE   mutant $label: a mutated text is gone from the model"; return ;;
		*) echo "ERROR   mutant $label"; return ;;
	esac
	if [ "$out" = "$rule" ]; then
		echo "CAUGHT  mutant $label: $rule"
	elif [ "$out" = "deadlock" ]; then
		echo "DEADLOCK mutant $label: TLC reached a deadlock before $rule could fail"
	else
		echo "MISSED  mutant $label: $rule still holds"
	fi
}

mutant() {
	local rule="$2"
	case "$MODE" in
		--model) [ "$rule" != "$LIVENESS" ] && spawn run_mutant "$@" ;;
		--liveness) [ "$rule" = "$LIVENESS" ] && spawn run_mutant "$@" ;;
	esac
	return 0
}

case "$MODE" in
	gate)
		current_code >"$WORK/result-current" 2>&1
		report "$WORK/result-current"
		exit $STATUS
		;;
	--model)
		for rule in oneExtractionPerVideoVersion oneExtractionAtATime extractsOnlyEligibleVideos; do
			spawn counter_2024 "$rule"
		done
		;;
	--liveness)
		spawn current_code_liveness
		;;
esac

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
mutant source-ignores-type extractsOnlyEligibleVideos \
	"underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v];"
mutant no-exists-check shownThumbnailIsOnDisk \
	"	if (outcome === 'exists' && !thumbnailOnDisk[videoOf(r)]) return;
" ""

collect
exit $STATUS
