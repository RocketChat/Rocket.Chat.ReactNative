#!/usr/bin/env bash
set -uo pipefail

EVERYSTATE="everystate@0.4.6"
DEADLINE_SECONDS=60
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
MODEL_DIR="$SKILL_DIR/model"
CONFORMANCE_TEST="$SKILL_DIR/__tests__/videoThumbnail.conform.test.ts"
WORK="$(mktemp -d)"
STATUS=0

REQUESTS_RULES="oneExtractionPerVideoVersion loadNeverRejects subscribersNotifiedOnSettle shownThumbnailIsOnDisk completedVideoGetsThumbnail"
REQUESTS_KNOWN_BROKEN="oldGenerationNeverExtracts"
QUEUE_RULES="oneExtractionAtATime queueNeverStalls extractsOnScreenFirst failsOnlyOnOwnError"
SOURCE_RULES="extractsOnlyEligibleVideos"

ANCHORS=(
	"app/lib/methods/videoThumbnail.ts|const setEntry = (videoUri: string, entry: TThumbnailEntry) => {"
	"app/lib/methods/videoThumbnail.ts|cacheGeneration += 1;"
	"app/lib/methods/videoThumbnail.ts|entries.clear();"
	"app/lib/methods/videoThumbnail.ts|if (waitingExtractions[index].isOnScreen()) {"
	"app/lib/methods/videoThumbnail.ts|return waitingExtractions.length - 1;"
	"app/lib/methods/videoThumbnail.ts|const [next] = waitingExtractions.splice(findNextExtractionIndex(), 1);"
	"app/lib/methods/videoThumbnail.ts|isExtracting = !!next;"
	"app/lib/methods/videoThumbnail.ts|next?.start();"
	"app/lib/methods/videoThumbnail.ts|Promise.resolve().then(task).then(resolve, reject).finally(startNextExtraction);"
	"app/lib/methods/videoThumbnail.ts|if (!isExtracting) {"
	"app/lib/methods/videoThumbnail.ts|return video.exists ? { size: video.size, modificationTime: video.modificationTime } : null;"
	"app/lib/methods/videoThumbnail.ts|first?.size === second?.size && first?.modificationTime === second?.modificationTime;"
	"app/lib/methods/videoThumbnail.ts|const videoVersion = await getVideoVersion(videoUri);"
	"app/lib/methods/videoThumbnail.ts|const { uri } = await getThumbnailAsync(videoUri, { time: 0, quality: THUMBNAIL_QUALITY });"
	"app/lib/methods/videoThumbnail.ts|await FileSystem.moveAsync({ from: uri, to: thumbnailPath });"
	"app/lib/methods/videoThumbnail.ts|return { state: 'failed', videoVersion };"
	"app/lib/methods/videoThumbnail.ts|if (previousFailure && isSameVideoVersion(await getVideoVersion(videoUri), previousFailure.videoVersion)) {"
	"app/lib/methods/videoThumbnail.ts|const cached = await FileSystem.getInfoAsync(thumbnailPath);"
	"app/lib/methods/videoThumbnail.ts|if (cached.exists) {"
	"app/lib/methods/videoThumbnail.ts|() => (isCurrentRequest() ? extractThumbnail(videoUri, thumbnailPath) : Promise.resolve(null)),"
	"app/lib/methods/videoThumbnail.ts|return entry?.state === 'ready' ? entry.uri : null;"
	"app/lib/methods/videoThumbnail.ts|if (entry?.state === 'ready' || entry?.state === 'pending') {"
	"app/lib/methods/videoThumbnail.ts|const requestGeneration = cacheGeneration;"
	"app/lib/methods/videoThumbnail.ts|const isCurrentRequest = () => requestGeneration === cacheGeneration;"
	"app/lib/methods/videoThumbnail.ts|entries.set(videoUri, { state: 'pending' });"
	"app/lib/methods/videoThumbnail.ts|return resolveThumbnail(videoUri, isCurrentRequest, isOnScreen, entry)"
	"app/lib/methods/videoThumbnail.ts|return entry ?? { state: 'failed', videoVersion: null };"
	"app/lib/methods/videoThumbnail.ts|if (settled && isCurrentRequest()) {"
	"app/containers/message/hooks/useVideoThumbnail.ts|localVideoUri ? getCachedVideoThumbnail(localVideoUri) : null"
	"app/containers/message/hooks/useVideoThumbnail.ts|loadVideoThumbnail(localVideoUri, () => isMessageOnScreen(messageId));"
	"app/containers/message/hooks/useVideoThumbnail.ts|}, [localVideoUri, messageId]);"
	"app/lib/methods/messagesOnScreen.ts|[...onScreenMessageIdsByList].some(onScreenMessageIds => onScreenMessageIds.has(messageId));"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|onScreenMessageIds.clear();"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|onScreenMessageIds.add(item.id);"
	"app/views/RoomView/List/components/List.tsx|const [viewabilityConfigCallbackPairs] = useState(() => [...floatingDateViewabilityPairs, messagesOnScreenViewabilityPair]);"
	"app/containers/message/components/Attachments/Video.tsx|const isPlayable = (file: IAttachment) => !file.video_type || SUPPORTED_TYPES.includes(file.video_type);"
	"app/containers/message/components/Attachments/Video.tsx|if (!localUri || !LOCAL_DOCUMENT_DIRECTORY || !localUri.startsWith(LOCAL_DOCUMENT_DIRECTORY)) {"
	"app/containers/message/components/Attachments/Video.tsx|return status === 'downloaded' && !encrypted && isPlayable(file) ? localUri : null;"
	"app/containers/message/components/Attachments/Video.tsx|const thumbnailUri = useVideoThumbnail(getThumbnailSource({ status, encrypted, file }), messageId);"
	"app/containers/message/components/Attachments/Video.tsx|<Thumbnail status={status} encrypted={isEncrypted} file={currentFile} />"
	"app/containers/message/components/Attachments/Video.tsx|if (!isPlayable(currentFile)) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const [status, dispatchDownloadEvent] = useReducer(downloadStatusReducer, 'to-download');"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const currentFile = fileOverrides ? { ...file, ...fileOverrides } : file;"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isEncrypted = currentFile.e2e === 'pending';"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|emitter.on(\`downloadMedia\${url}\`, downloadMediaListener);"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|setDecrypted();"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|setFileOverrides(prev => ({ ...prev, title_link: uri }));"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|setFileOverrides(prev => ({ ...prev, e2e: 'done' }));"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (result?.exists && !isEncrypted) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isCached = await checkCache();"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (isDownloadActive(url)) {"
	"app/lib/methods/handleMediaDownload.ts|const folderPath = \`\${LOCAL_DOCUMENT_DIRECTORY}\${serverUrlParsed}\${messageId}/\`;"
	"app/lib/methods/handleMediaDownload.ts|downloadQueue[downloadKey] = FileSystem.createDownloadResumable(downloadUrl, path, {"
	"app/lib/methods/handleMediaDownload.ts|await Encryption.addFileToDecryptFileQueue(messageId, result.uri, encryption, originalChecksum);"
	"app/lib/methods/handleMediaDownload.ts|e2e: encryption ? 'done' : undefined"
	"app/lib/methods/handleMediaDownload.ts|emitter.emit(\`downloadMedia\${downloadUrl}\`, result.uri);"
	"app/lib/methods/clearCache.ts|await deleteMediaFiles(server);"
)

everystate() {
	(cd "$REPO_ROOT" && pnpm -s dlx "$EVERYSTATE" "$@")
}

write_config() {
	local config="$1" kind="$2" rules="$3" code2024="${4:-FALSE}"
	if [ "$kind" = "PROPERTY" ]; then
		printf 'CONSTANTS Code2024 = %s\nSPECIFICATION Spec\nPROPERTY %s\n' "$code2024" "$rules" >"$config"
	else
		printf 'CONSTANTS Code2024 = %s\nINIT Init\nNEXT Next\nINVARIANTS %s\n' "$code2024" "$rules" >"$config"
	fi
}

json_field() {
	python3 -c 'import json, sys; result = json.loads(sys.stdin.read().strip().splitlines()[-1]); print(result.get(sys.argv[1], ""))' "$1"
}

check_model() {
	local spec="$1" kind="$2" rules="$3" code2024="${4:-FALSE}" label="$5"
	local dir="$WORK/$label"
	mkdir -p "$dir"
	write_config "$dir/check.cfg" "$kind" "$rules" "$code2024"
	everystate -workers auto -json -config "$dir/check.cfg" "$spec" >"$dir/result.json" 2>"$dir/stderr.txt"
	local status name
	status="$(json_field status <"$dir/result.json" 2>/dev/null)"
	name="$(json_field name <"$dir/result.json" 2>/dev/null)"
	case "$status" in
		ok) echo "holds $(json_field distinct <"$dir/result.json")" ;;
		invariant | property | liveness | temporal) echo "breaks $name" ;;
		deadlock) echo "deadlock" ;;
		*) echo "error $dir" ;;
	esac
}

check_anchors() {
	for anchor in "${ANCHORS[@]}"; do
		local file="${anchor%%|*}" text="${anchor#*|}"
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

expect_holds() {
	local model="$1" rules="$2"
	local result
	result="$(check_model "$MODEL_DIR/$model.tla" INVARIANTS "$rules" FALSE "gate-$model")"
	case "$result" in
		holds*) echo "PASS  $model: ${result#holds } distinct states; holds: $rules" ;;
		*) echo "FAIL  $model: $result"; STATUS=1 ;;
	esac
}

expect_known_finding() {
	local model="$1" rule="$2"
	local result
	result="$(check_model "$MODEL_DIR/$model.tla" INVARIANTS "$rule" FALSE "finding-$rule")"
	if [ "$result" = "breaks $rule" ]; then
		echo "KNOWN $model: $rule breaks on the current code (see Known findings in SKILL.md)"
	else
		echo "FAIL  $model: $rule was recorded as broken, now: $result"
		STATUS=1
	fi
}

check_conformance() {
	local log="$WORK/conformance.log"
	mkdir -p "$WORK/traces"
	if (cd "$REPO_ROOT" && VIDEO_THUMBNAIL_TRACE_DIR="$WORK/traces" pnpm -s jest --ci --runTestsByPath "$CONFORMANCE_TEST" >"$log" 2>&1); then
		echo "PASS  conformance: recorded runs of videoThumbnail.ts conform to the models"
	else
		echo "FAIL  conformance: see $log (traces in $WORK/traces)"
		STATUS=1
	fi
}

gate() {
	check_anchors
	expect_holds VideoThumbnailRequests "$REQUESTS_RULES"
	expect_known_finding VideoThumbnailRequests "$REQUESTS_KNOWN_BROKEN"
	expect_holds VideoThumbnailQueue "$QUEUE_RULES"
	expect_holds VideoThumbnailSource "$SOURCE_RULES"
	check_conformance
	return $STATUS
}

mutate() {
	local source="$1" target="$2"
	shift 2
	python3 - "$source" "$target" "$@" <<'PY'
import sys
source, target = sys.argv[1:3]
edits = sys.argv[3:]
text = open(source).read()
for find, replace in zip(edits[0::2], edits[1::2]):
    if text.count(find) != 1:
        sys.exit(3)
    text = text.replace(find, replace, 1)
open(target, "w").write(text)
PY
}

mutant() {
	local model="$1" label="$2" kind="$3" rule="$4"
	shift 4
	local dir="$WORK/mutant-$label"
	mkdir -p "$dir"
	if ! mutate "$MODEL_DIR/$model.tla" "$dir/$model.tla" "$@"; then
		echo "STALE   mutant $label: a mutated text is gone from $model.tla"
		STATUS=1
		return
	fi
	local result
	result="$(check_model "$dir/$model.tla" "$kind" "$rule" FALSE "mutant-$label")"
	if [[ " $REQUESTS_KNOWN_BROKEN " == *" $rule "* ]]; then
		echo "KNOWN   mutant $label: $rule already breaks on the current code, so this mutant shows nothing until that finding is fixed"
	elif [ "$result" = "breaks $rule" ]; then
		echo "CAUGHT  mutant $label: $rule"
	elif [ "$result" = "deadlock" ]; then
		echo "DEADLOCK mutant $label: the model deadlocked before $rule could fail"
		STATUS=1
	else
		echo "MISSED  mutant $label: $rule: $result"
		STATUS=1
	fi
}

counter_model() {
	local model="$1" rule="$2"
	local result
	result="$(check_model "$MODEL_DIR/$model.tla" INVARIANTS "$rule" TRUE "2024-$model")"
	if [ "$result" = "breaks $rule" ]; then
		echo "CAUGHT  2024 Video.tsx (getThumbnailAsync on every mount, no cache, no queue) in $model: $rule"
	else
		echo "MISSED  2024 Video.tsx in $model: $rule: $result"
		STATUS=1
	fi
}

liveness() {
	local result
	result="$(check_model "$MODEL_DIR/VideoThumbnailRequests.tla" PROPERTY pendingEntrySettles FALSE liveness)"
	case "$result" in
		holds*) echo "PASS  VideoThumbnailRequests: pendingEntrySettles holds (${result#holds } distinct states)" ;;
		*) echo "FAIL  VideoThumbnailRequests: pendingEntrySettles: $result"; STATUS=1 ;;
	esac
}

model_checks() {
	counter_model VideoThumbnailRequests oneExtractionPerVideoVersion
	counter_model VideoThumbnailQueue oneExtractionAtATime
	counter_model VideoThumbnailSource extractsOnlyEligibleVideos
	liveness

	local requests=VideoThumbnailRequests queue=VideoThumbnailQueue source=VideoThumbnailSource
	local cite_vt="app/lib/methods/videoThumbnail.ts"
	local cite_video="app/containers/message/components/Attachments/Video.tsx"

	mutant $requests no-shared-request INVARIANTS oneExtractionPerVideoVersion \
		'ReturnsEarly == entry.state \in {"ready", "pending"}' 'ReturnsEarly == entry.state \in {"ready"}'
	mutant $requests retries-unchanged-file INVARIANTS oneExtractionPerVideoVersion \
		'/\ IsSameVideoVersion(GetVideoVersion, request[r].previous.version)' '/\ FALSE'
	mutant $requests failure-recorded-without-version INVARIANTS oneExtractionPerVideoVersion \
		'Settle(r, Failed(request[r].extracted))' 'Settle(r, Failed(NoVersion))'
	mutant $requests version-read-after-failure INVARIANTS completedVideoGetsThumbnail \
		'Settle(r, Failed(request[r].extracted))' 'Settle(r, Failed(GetVideoVersion))'
	mutant $requests pre-queue-version-recorded INVARIANTS oneExtractionPerVideoVersion \
		'[stage |-> IF entry.state = "failed" THEN "versionCheck" ELSE "diskCheck",' '[stage |-> "versionCheck",' \
		'ELSE /\ request'"'"' = [request EXCEPT ![r].stage = "diskCheck"]' 'ELSE /\ request'"'"' = [request EXCEPT ![r].stage = "diskCheck", ![r].extracted = GetVideoVersion]' \
		'![r].extracted = GetVideoVersion,
' ''
	mutant $requests outer-catch-records-null INVARIANTS oneExtractionPerVideoVersion \
		'OuterCatch(r) == IF request[r].previous.state = "failed" THEN request[r].previous ELSE Failed(NoVersion)' 'OuterCatch(r) == Failed(NoVersion)'
	mutant $requests size-only-comparison INVARIANTS completedVideoGetsThumbnail \
		'first.size = second.size /\ first.mtime = second.mtime' 'first.size = second.size'
	mutant $requests failure-never-retried INVARIANTS completedVideoGetsThumbnail \
		'{"ready", "pending"}' '{"ready", "pending", "failed"}'
	mutant $requests no-reset-call INVARIANTS shownThumbnailIsOnDisk \
		'  /\ ResetVideoThumbnails
' '  /\ UNCHANGED <<cacheGeneration, entry, subscribersSeeReady>>
'
	mutant $requests no-generation-check INVARIANTS shownThumbnailIsOnDisk \
		"/\\ IsCurrentRequest(r)   \\* $cite_vt:136" ''
	mutant $requests no-generation-check-in-queue INVARIANTS oldGenerationNeverExtracts \
		"IF IsCurrentRequest(r)   \\* $cite_vt:111" 'IF TRUE'
	mutant $requests no-exists-check INVARIANTS shownThumbnailIsOnDisk \
		"ELSE IF thumbnailOnDisk   \\* $cite_vt:107" 'ELSE IF TRUE'
	mutant $requests settle-without-notify INVARIANTS subscribersNotifiedOnSettle \
		'  /\ subscribersSeeReady'"'"' = (settled.state = "ready")' '  /\ UNCHANGED subscribersSeeReady'
	mutant $requests no-failure-handler-rejects INVARIANTS loadNeverRejects \
		'  /\ Settle(r, OuterCatch(r))
  /\ UNCHANGED loadRejected' '  /\ loadRejected'"'"' = TRUE
  /\ request'"'"' = [request EXCEPT ![r] = Idle]
  /\ UNCHANGED <<entry, subscribersSeeReady>>'
	mutant $requests no-failure-handler-hangs PROPERTY pendingEntrySettles \
		'  /\ Settle(r, OuterCatch(r))
  /\ UNCHANGED loadRejected' '  /\ loadRejected'"'"' = TRUE
  /\ request'"'"' = [request EXCEPT ![r] = Idle]
  /\ UNCHANGED <<entry, subscribersSeeReady>>'
	mutant $requests rejection-never-settles PROPERTY pendingEntrySettles \
		'QueueRejection(r) == RejectionCaught(r)' 'QueueRejection(r) ==
  /\ request'"'"' = [request EXCEPT ![r] = Idle]
  /\ UNCHANGED <<entry, subscribersSeeReady, loadRejected>>'

	mutant $queue no-serial-queue INVARIANTS oneExtractionAtATime \
		"IF ~isExtracting   \\* $cite_vt:69" 'IF TRUE'
	mutant $queue extracting-flag-never-reset INVARIANTS queueNeverStalls \
		"isExtracting' = FALSE   \\* $cite_vt:57" "isExtracting' = isExtracting"
	mutant $queue no-next-after-extraction INVARIANTS queueNeverStalls \
		'  /\ StartNextExtraction(waitingExtractions, [stage EXCEPT ![t] = IF rejects THEN "taskRejected" ELSE "taskResolved"])' \
		'  /\ stage'"'"' = [stage EXCEPT ![t] = IF rejects THEN "taskRejected" ELSE "taskResolved"]
  /\ UNCHANGED <<waitingExtractions, isExtracting, startedOffScreenOverOnScreen>>'
	mutant $queue ignores-on-screen INVARIANTS extractsOnScreenFirst \
		'  IN IF onScreenIndexes # {}' '  IN IF FALSE'
	mutant $queue hook-omits-on-screen INVARIANTS extractsOnScreenFirst \
		'IsOnScreen(t) == onScreen[t]' 'IsOnScreen(t) == FALSE'
	mutant $queue on-screen-read-when-queued INVARIANTS extractsOnScreenFirst \
		'VARIABLES stage, promise,' 'VARIABLES onScreenWhenQueued, stage, promise,' \
		'vars == <<stage, promise,' 'vars == <<onScreenWhenQueued, stage, promise,' \
		'Init ==
' 'Init ==
  /\ onScreenWhenQueued = [t \in Tasks |-> FALSE]
' \
		'IsOnScreen(t) == onScreen[t]' 'IsOnScreen(t) == onScreenWhenQueued[t]' \
		'Next ==
' 'QueueNext ==
' \
		'\* At most one frame extraction runs at a time.' 'Next ==
  /\ QueueNext
  /\ onScreenWhenQueued'"'"' = [t \in Tasks |-> IF stage[t] = "idle" /\ stage'"'"'[t] # "idle" THEN onScreen[t] ELSE onScreenWhenQueued[t]]

\* At most one frame extraction runs at a time.'
	mutant $queue shared-chain INVARIANTS failsOnlyOnOwnError \
		"promise' = [promise EXCEPT ![t] = IF rejects THEN" "promise' = [promise EXCEPT ![t] = IF rejects \\/ \\E u \\in Tasks : promise[u] = \"rejected\" THEN"

	mutant $source source-ignores-document-directory INVARIANTS extractsOnlyEligibleVideos \
		"  /\\ documentDirectory /\\ TitleLinkInDocumentDirectory   \\* $cite_video:32
" ''
	mutant $source source-ignores-download-status INVARIANTS extractsOnlyEligibleVideos \
		"  /\\ status = \"downloaded\"   \\* $cite_video:35
" ''
	mutant $source source-ignores-encryption INVARIANTS extractsOnlyEligibleVideos \
		"  /\\ ~IsEncrypted   \\* $cite_video:35
" ''
	mutant $source source-ignores-type INVARIANTS extractsOnlyEligibleVideos \
		"  /\\ IsPlayable   \\* $cite_video:35
" ''
	return $STATUS
}

echo "Tool output: $WORK"

if [ "${1:-}" = "--model" ]; then
	model_checks
	exit $?
fi

set -m
gate &
gate_pid=$!
(
	sleep "$DEADLINE_SECONDS"
	echo "TIMEOUT gate check passed ${DEADLINE_SECONDS} s; an unfinished check certifies nothing"
	kill -TERM -- "-$gate_pid" 2>/dev/null
) &
watchdog_pid=$!
wait "$gate_pid"
gate_status=$?
kill -TERM -- "-$watchdog_pid" 2>/dev/null
wait "$watchdog_pid" 2>/dev/null
exit "$gate_status"
