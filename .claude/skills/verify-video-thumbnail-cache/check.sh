#!/usr/bin/env bash
set -uo pipefail

TLA_TS="tla-ts@0.0.10"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
if [ "${1:-}" = "--run-job" ]; then WORK="$2"; else WORK="$(mktemp -d)"; fi
STATUS=0
MODEL="videoThumbnail"

RULES="oneExtractionPerVideoVersion oldGenerationNeverExtracts oneExtractionAtATime queueNeverStalls failsOnlyOnOwnError loadNeverRejects subscribersNotifiedOnSettle extractsOnlyEligibleVideos shownThumbnailIsOnDisk completedVideoGetsThumbnail extractsOnScreenFirst pendingEntrySettles"

[ "${1:-}" = "--run-job" ] || echo "Tool output: $WORK"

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

check_anchors() {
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
}

variant() {
	local run="$1" config="$2" only="$3"
	shift 3
	local dir="$WORK/$run"
	mkdir -p "$dir"
	python3 - "$SKILL_DIR/model/$MODEL.ts" "$dir/$MODEL.ts" "$config" "$only" "$RULES" "$@" <<'PY' || return 3
import sys
source, target, config, only, rules = sys.argv[1:6]
edits = sys.argv[6:]
DOWNLOADED_START = (
    "export const consistentStart = () =>\n",
    "export const consistentStart = () =>\n"
    "\t(['v1', 'v2'] as Video[]).every(\n"
    "\t\tv =>\n"
    "\t\t\tstatus[v] === 'downloaded' &&\n"
    "\t\t\t!encrypted[v] &&\n"
    "\t\t\tunderDocumentDirectory[v] &&\n"
    "\t\t\tvideoType[v] === 'video/mp4' &&\n"
    "\t\t\t!thumbnailOnDisk[v]\n"
    "\t) &&\n",
)
CONFIGS = {
    "wide": [("const MAX_EFFECTS = 3;", "const MAX_EFFECTS = 2;")],
    "liveness": [("const MAX_EFFECTS = 3;", "const MAX_EFFECTS = 2;"), DOWNLOADED_START],
    "queue": [DOWNLOADED_START],
}
text = open(source).read()
for find, replace in CONFIGS[config] + list(zip(edits[0::2], edits[1::2])):
    if find not in text:
        sys.exit(1)
    text = text.replace(find, replace, 1)
for rule in rules.split():
    keep = rule == only or (only == "invariants" and rule != "pendingEntrySettles")
    if keep:
        continue
    if rule == "pendingEntrySettles":
        text = text.replace("/** @leadsTo entrySettled */\nexport const pendingEntrySettles = ", "const pendingEntrySettles = ", 1)
    else:
        text = text.replace(f"export const {rule} = ", f"const {rule} = ", 1)
open(target, "w").write(text)
PY
	cp "$SKILL_DIR/model/$MODEL.view.ts" "$dir/" 2>/dev/null
	local liveness=()
	if [ "$only" = "pendingEntrySettles" ]; then liveness=(-lncheck final); fi
	(cd "$dir" && pnpm dlx "$TLA_TS" "$MODEL.ts" -workers "$WORKERS" ${liveness[@]+"${liveness[@]}"} >tlc.out 2>&1)
	local code=$?
	if grep -q "Invariant [A-Za-z]* is violated\|Temporal property [A-Za-z]* was violated" "$dir/tlc.out"; then
		grep -o "Invariant [A-Za-z]* is violated\|Temporal property [A-Za-z]* was violated" "$dir/tlc.out" | head -1 | sed -E 's/^(Invariant|Temporal property) ([A-Za-z]+) .*/\2/'
	elif grep -q "Deadlock reached" "$dir/tlc.out"; then
		echo "deadlock"
	elif [ $code -ne 0 ] || ! grep -q "Model checking completed. No error has been found." "$dir/tlc.out"; then
		echo "ERROR $run: the model did not check (see $dir/tlc.out)" >&2
		return 2
	fi
}

holds() {
	local label="$1" config="$2" only="$3"
	shift 3
	local out
	out="$(variant "$label-$config-$only" "$config" "$only" "$@")"
	case $? in
		0) ;;
		3) echo "STALE $label ($config): a text the run edits is gone from the model"; return 1 ;;
		*) return 1 ;;
	esac
	if [ -z "$out" ]; then
		echo "PASS  $label ($config): $only hold"
	else
		echo "FAIL  $label ($config): breaks $out"
		return 1
	fi
}

breaks() {
	local label="$1" config="$2" rule="$3"
	shift 3
	local out
	out="$(variant "$label-$config-$rule" "$config" "$rule" "$@")"
	case $? in
		0) ;;
		3) echo "STALE   $label ($config): a mutated text is gone from the model"; return 1 ;;
		*) return 1 ;;
	esac
	if [ "$out" = "$rule" ]; then
		echo "CAUGHT  $label ($config): $rule"
	elif [ "$out" = "deadlock" ]; then
		echo "DEADLOCK $label ($config): TLC reached a deadlock before $rule could fail"
		return 1
	else
		echo "MISSED  $label ($config): $rule still holds"
		return 1
	fi
}

JOBS=0
job() {
	printf '%s\0' "$@" >"$WORK/job-$JOBS.args"
	JOBS=$((JOBS + 1))
}

run_job() {
	local index="$1" out="$WORK/job-$1.txt" args=() arg
	while IFS= read -r -d '' arg; do args+=("$arg"); done <"$WORK/job-$index.args"
	"${args[@]}" >"$out" 2>&1
	echo $? >"$out.code"
}

collect() {
	local index
	for ((index = 0; index < JOBS; index++)); do echo "$index"; done |
		xargs -P "$PARALLEL" -I{} env SKILL_DIR="$SKILL_DIR" WORKERS=1 bash "$0" --run-job "$WORK" {} || STATUS=1
	for ((index = 0; index < JOBS; index++)); do
		cat "$WORK/job-$index.txt"
		if [ "$(cat "$WORK/job-$index.txt.code" 2>/dev/null)" != 0 ]; then STATUS=1; fi
	done
}

mutant() {
	local label="$1" rule="$2" config="$3"
	shift 3
	job breaks "mutant $label" "$config" "$rule" "$@"
}

if [ "${1:-}" = "--run-job" ]; then
	WORKERS="${WORKERS:-1}"
	run_job "$3"
	exit 0
fi

check_anchors

if [ "${1:-}" != "--model" ]; then
	WORKERS="${WORKERS:-auto}"
	holds "current code" wide invariants || STATUS=1
	holds "current code" queue invariants || STATUS=1
	holds "current code" liveness pendingEntrySettles || STATUS=1
	exit $STATUS
fi

CORES="$(sysctl -n hw.ncpu 2>/dev/null || nproc)"
PARALLEL="$CORES"
for rule in oneExtractionPerVideoVersion oneExtractionAtATime extractsOnlyEligibleVideos; do
	job breaks "2024 Video.tsx (getThumbnailAsync on every mount, no cache)" wide "$rule" \
		"const CODE_2024: number = 0;" "const CODE_2024: number = 1;"
done

mutant no-shared-request oneExtractionPerVideoVersion wide \
	"if (entries[v] === 'ready' || entries[v] === 'pending') {" "if (entries[v] === 'ready') {"
mutant retries-unchanged-file oneExtractionPerVideoVersion wide \
	"} else if (isSameVideoVersion(getVideoVersion(videoOf(r)), previousFailure[r])) {" "} else if (false) {"
mutant failure-recorded-without-version oneExtractionPerVideoVersion wide \
	"		ownError[r] = true;
		settleRequest(r, 'failed', extractionVideoVersion[r]);" "		ownError[r] = true;
		settleRequest(r, 'failed', 'null');"
mutant version-read-after-failure completedVideoGetsThumbnail wide \
	"		ownError[r] = true;
		settleRequest(r, 'failed', extractionVideoVersion[r]);" "		ownError[r] = true;
		settleRequest(r, 'failed', getVideoVersion(videoOf(r)));"
mutant pre-queue-version-recorded oneExtractionPerVideoVersion wide \
	"	stage[r] = entries[v] === 'failed' ? 'versionCheck' : 'diskCheck';" "	stage[r] = 'versionCheck';" \
	"		ownError[r] = true;
		settleRequest(r, 'failed', extractionVideoVersion[r]);" "		ownError[r] = true;
		settleRequest(r, 'failed', requestVideoVersion[r]);"
mutant outer-catch-records-null oneExtractionPerVideoVersion queue \
	"const outerCatchFailureVersion = (r: Request): VideoVersion => (previousFailure[r] === 'noFailure' ? 'null' : previousFailure[r]);" "const outerCatchFailureVersion = (r: Request): VideoVersion => 'null';"
mutant size-only-comparison completedVideoGetsThumbnail wide \
	"const isSameVideoVersion = (first: VideoVersion, second: PreviousFailure) => first === second;" "const isSameVideoVersion = (first: VideoVersion, second: PreviousFailure) =>
	(first === 'encrypted' ? 'complete' : first) === (second === 'encrypted' ? 'complete' : second);"
mutant failure-never-retried completedVideoGetsThumbnail wide \
	"	previousFailure[r] = entries[v] === 'failed' ? failedVideoVersion[v] : 'noFailure';
" "	previousFailure[r] = entries[v] === 'failed' ? failedVideoVersion[v] : 'noFailure';
	if (previousFailure[r] !== 'noFailure') {
		previousFailure[r] = 'noFailure';
		requestGeneration[r] = 0;
		return;
	}
"
mutant no-reset-call shownThumbnailIsOnDisk wide \
	"	resetVideoThumbnails();
};" "};"
mutant no-generation-check completedVideoGetsThumbnail wide \
	"} else if (outcome !== 'skipped' && isCurrentRequest(r)) {" "} else if (outcome !== 'skipped') {"
mutant no-generation-check-in-queue oldGenerationNeverExtracts wide \
	"	if (!isCurrentRequest(r)) {
		settleRequest(r, 'skipped', 'null');
		startNextExtraction();
	} else if (outcome === 'rejects') {" "	if (outcome === 'rejects') {"
mutant no-serial-queue oneExtractionAtATime wide \
	"	if (!isExtracting) {" "	if (true) {"
mutant ignores-on-screen extractsOnScreenFirst queue \
	"	const newestOnScreen = waitingExtractions.toReversed().findIndex(r => isOnScreen(r));
	return newestOnScreen === -1 ? waitingExtractions.length - 1 : waitingExtractions.length - 1 - newestOnScreen;" "	return waitingExtractions.length - 1;"
mutant hook-omits-on-screen extractsOnScreenFirst queue \
	"const isOnScreen = (r: Request) => messageOnScreen[videoOf(r)];" "const isOnScreen = (r: Request) => false;"
mutant on-screen-read-when-queued extractsOnScreenFirst queue \
	"let messageOnScreen: Record<Video, boolean> = { v1: false, v2: false };
" "let messageOnScreen: Record<Video, boolean> = { v1: false, v2: false };
let onScreenWhenQueued: Record<Request, boolean> = { v1x: false, v1y: false, v2x: false, v2y: false };
" \
	"const isOnScreen = (r: Request) => messageOnScreen[videoOf(r)];" "const isOnScreen = (r: Request) => onScreenWhenQueued[r];" \
	"	stage[r] = 'queued';
	waitingExtractions.push(r);" "	stage[r] = 'queued';
	onScreenWhenQueued[r] = messageOnScreen[videoOf(r)];
	waitingExtractions.push(r);"
mutant no-next-after-extraction queueNeverStalls wide \
	"	}
	startNextExtraction();
};" "	}
};" \
	"		settleRequest(r, 'skipped', 'null');
		startNextExtraction();" "		settleRequest(r, 'skipped', 'null');" \
	"		failOnOwnReadError(r);
		startNextExtraction();" "		failOnOwnReadError(r);"
mutant extracting-flag-never-reset queueNeverStalls wide \
	"	isExtracting = hasNext;" "	isExtracting = isExtracting || hasNext;"
mutant rejection-never-settles pendingEntrySettles liveness \
	"		failOnOwnReadError(r);
		startNextExtraction();" "		settleRequest(r, 'skipped', 'null');
		startNextExtraction();"
mutant retry-read-rejection-never-settles pendingEntrySettles liveness \
	"	if (outcome === 'rejects') {
		failOnOwnReadError(r);
	} else if (isSameVideoVersion(" "	if (outcome === 'rejects') {
		settleRequest(r, 'skipped', 'null');
	} else if (isSameVideoVersion("
mutant no-failure-handler-rejects loadNeverRejects wide \
	"	settleRequest(r, 'failed', outerCatchFailureVersion(r));
};" "	settleRequest(r, 'rejected', 'null');
};"
mutant no-failure-handler-hangs pendingEntrySettles liveness \
	"	settleRequest(r, 'failed', outerCatchFailureVersion(r));
};" "	settleRequest(r, 'rejected', 'null');
};"
mutant settle-without-notify subscribersNotifiedOnSettle wide \
	"	subscribersSeeReady[v] = entry === 'ready';
" ""
mutant source-ignores-download-status extractsOnlyEligibleVideos wide \
	"underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "underDocumentDirectory[v] && !encrypted[v] && isPlayable(v);"
mutant source-ignores-encryption extractsOnlyEligibleVideos wide \
	"underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "underDocumentDirectory[v] && status[v] === 'downloaded' && isPlayable(v);"
mutant source-ignores-document-directory extractsOnlyEligibleVideos wide \
	"underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);"
mutant source-ignores-type extractsOnlyEligibleVideos wide \
	"underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v] && isPlayable(v);" "underDocumentDirectory[v] && status[v] === 'downloaded' && !encrypted[v];"
mutant no-exists-check shownThumbnailIsOnDisk wide \
	"	if (outcome === 'exists' && !thumbnailOnDisk[videoOf(r)]) return;
" ""

collect
exit $STATUS
