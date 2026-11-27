#!/usr/bin/env bash
set -uo pipefail

TLA_TS="tla-ts@0.0.10"
SKILL_DIR="${SKILL_DIR:-$(cd "$(dirname "$0")" && pwd)}"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"
WORK="$(mktemp -d)"
STATUS=0
MODEL="videoThumbnail"

RULES="oneExtractionPerVideo oneExtractionAtATime failsOnlyOnOwnError failedNeverRetries callersNeverReject extractsOnlyEligibleVideos shownThumbnailIsOnDisk callerWaiting"
OPEN_BUGS="extractsOnlyEligibleVideos shownThumbnailIsOnDisk"
WITHOUT_BUG_PATHS=("const PARTIAL_FILE_CACHE_HITS: number = 1;" "const PARTIAL_FILE_CACHE_HITS: number = 0;" "const CACHE_CLEARS: number = 1;" "const CACHE_CLEARS: number = 0;")

echo "Tool output: $WORK"

ANCHORS=(
	"app/lib/methods/videoThumbnail.ts|if (entry?.state === 'ready') {"
	"app/lib/methods/videoThumbnail.ts|if (entry?.state === 'failed') {"
	"app/lib/methods/videoThumbnail.ts|if (entry?.state === 'pending') {"
	"app/lib/methods/videoThumbnail.ts|return entry.request;"
	"app/lib/methods/videoThumbnail.ts|entries.set(videoUri, { state: 'pending', request });"
	"app/lib/methods/videoThumbnail.ts|setEntry(videoUri, { state: 'ready', uri });"
	"app/lib/methods/videoThumbnail.ts|setEntry(videoUri, { state: 'failed' });"
	"app/lib/methods/videoThumbnail.ts|return null;"
	"app/lib/methods/videoThumbnail.ts|const cached = await FileSystem.getInfoAsync(thumbnailPath);"
	"app/lib/methods/videoThumbnail.ts|if (cached.exists) {"
	"app/lib/methods/videoThumbnail.ts|return entry?.state === 'ready' ? entry.uri : null;"
	"app/lib/methods/videoThumbnail.ts|return runSerially(() => extractThumbnail(videoUri, thumbnailPath));"
	"app/lib/methods/videoThumbnail.ts|const run = extractionQueueTail.then(task);"
	"app/lib/methods/videoThumbnail.ts|extractionQueueTail = run.catch(() => undefined);"
	"app/lib/methods/videoThumbnail.ts|const { uri } = await getThumbnailAsync(videoUri, { time: 0, quality: THUMBNAIL_QUALITY });"
	"app/lib/methods/videoThumbnail.ts|await FileSystem.moveAsync({ from: uri, to: thumbnailPath });"
	"app/containers/message/hooks/useVideoThumbnail.ts|loadVideoThumbnail(localVideoUri);"
	"app/containers/message/hooks/useVideoThumbnail.ts|}, [localVideoUri]);"
	"app/containers/message/components/Attachments/Video.tsx|if (!localUri || !LOCAL_DOCUMENT_DIRECTORY || !localUri.startsWith(LOCAL_DOCUMENT_DIRECTORY)) {"
	"app/containers/message/components/Attachments/Video.tsx|const isSupported = !file.video_type || isTypeSupported(file.video_type);"
	"app/containers/message/components/Attachments/Video.tsx|return status === 'downloaded' && !encrypted && isSupported ? localUri : null;"
	"app/containers/message/components/Attachments/Video.tsx|const thumbnailUri = useVideoThumbnail(getThumbnailSource({ status, encrypted, file }));"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isEncrypted = currentFile.e2e === 'pending';"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|setFileOverrides(prev => ({ ...prev, title_link: uri }));"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (result?.exists && !isEncrypted) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isCached = await checkCache();"
	"app/lib/methods/handleMediaDownload.ts|downloadQueue[downloadKey] = FileSystem.createDownloadResumable(downloadUrl, path, {"
	"app/lib/methods/handleMediaDownload.ts|const file = await getFileInfoAsync(filePath);"
	"app/lib/methods/handleMediaDownload.ts|await FileSystem.deleteAsync(path, { idempotent: true });"
	"app/lib/methods/clearCache.ts|await deleteMediaFiles(server);"
)

for anchor in "${ANCHORS[@]}"; do
	file="${anchor%%|*}"
	text="${anchor#*|}"
	if ! grep -qF -- "$text" "$REPO_ROOT/$file"; then
		echo "DRIFT $file no longer has: $text"
		STATUS=1
	fi
done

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
    if rule == "callerWaiting":
        text = text.replace("/** @leadsTo callerSettled */\nexport const callerWaiting = ", "const callerWaiting = ", 1)
    else:
        text = text.replace(f"export const {rule} = ", f"const {rule} = ", 1)
open(target, "w").write(text)
PY
	(cd "$dir" && pnpm dlx "$TLA_TS" "$MODEL.ts" >tlc.out 2>&1)
	local code=$?
	if grep -q "Invariant [A-Za-z]* is violated\|Temporal property [A-Za-z]* was violated" "$dir/tlc.out"; then
		echo "$only"
	elif grep -q "Deadlock reached" "$dir/tlc.out"; then
		echo "deadlock"
	elif [ $code -ne 0 ] || ! grep -q "Model checking completed. No error has been found." "$dir/tlc.out"; then
		echo "ERROR $run: the model did not check (see $dir/tlc.out)" >&2
		return 2
	fi
}

broken() {
	local run="$1"
	shift
	local found="" rule out
	for rule in $RULES; do
		out="$(variant "$run-$rule" "$rule" "$@")" || return $?
		if [ -n "$out" ]; then found="$found $out"; fi
	done
	echo "${found# }"
}

expect() {
	local label="$1" recorded="$2"
	shift 2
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
		elif [ "$found" = "$OPEN_BUGS" ]; then
			echo "BUG   $label: breaks $found"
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
	local out
	out="$(variant "mutant-$label" "$rule" "${WITHOUT_BUG_PATHS[@]}" "$@")"
	case $? in
		0) ;;
		3) echo "STALE   mutant $label: a mutated text is gone from the model"; STATUS=1; return ;;
		*) STATUS=1; return ;;
	esac
	if [ -n "$out" ]; then
		echo "CAUGHT  mutant $label: $rule"
	else
		echo "MISSED  mutant $label: $rule still holds"
		STATUS=1
	fi
}

expect "current code" "$OPEN_BUGS" current
expect "current code without partial-file cache hits or cache clears" "" without-bug-paths "${WITHOUT_BUG_PATHS[@]}"
expect "2024 Video.tsx (getThumbnailAsync on every mount, no cache)" \
	"oneExtractionPerVideo oneExtractionAtATime extractsOnlyEligibleVideos" \
	v2024 "const CODE_2024: number = 0;" "const CODE_2024: number = 1;" "${WITHOUT_BUG_PATHS[@]}"

mutant no-shared-request oneExtractionPerVideo \
	"if (entries[v] === 'pending') {" "if (entries[v] === 'pending' && false) {"
mutant failure-not-cached failedNeverRetries \
	"if (entries[v] === 'ready' || entries[v] === 'failed') {" "if (entries[v] === 'ready') {"
mutant no-serial-queue oneExtractionAtATime \
	"if (queue.length === 0 || queue[0] !== v || running.length > 0) return;" "if (!queue.includes(v)) return;" \
	"	queue.shift();" "	queue = queue.filter(other => other !== v);"
mutant tail-without-catch failsOnlyOnOwnError \
	"		ownErrors.add(v);
		extractionQueueTail = 'resolved';" "		ownErrors.add(v);
		extractionQueueTail = 'rejected';"
mutant no-failure-handler-rejects callersNeverReject \
	"		extractionQueueTail = 'resolved';
		settleRequest(v, 'null');" "		extractionQueueTail = 'resolved';
		settleRequest(v, 'rejected');"
mutant no-failure-handler-hangs callerWaiting \
	"		extractionQueueTail = 'resolved';
		settleRequest(v, 'null');" "		extractionQueueTail = 'resolved';
		settleRequest(v, 'rejected');"
mutant source-ignores-download-status extractsOnlyEligibleVideos \
	"	status[v] === 'downloaded' &&
	!encrypted[v];" "	!encrypted[v];"
mutant source-ignores-encryption extractsOnlyEligibleVideos \
	"	status[v] === 'downloaded' &&
	!encrypted[v];" "	status[v] === 'downloaded';"
mutant source-ignores-document-directory extractsOnlyEligibleVideos \
	"	underDocumentDirectory[v] &&
	(videoType" "	(videoType"
mutant source-ignores-type extractsOnlyEligibleVideos \
	"(videoType[v] === 'none' || isTypeSupported(videoType[v])) &&" ""
mutant no-exists-check shownThumbnailIsOnDisk \
	"	if (outcome === 'exists' && !thumbnailOnDisk[v]) return;
" ""

exit $STATUS
