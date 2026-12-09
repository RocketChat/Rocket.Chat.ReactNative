# Sourced by check.sh and mutants.sh: greps the covered files for the lines the model mirrors.
# Needs REPO_ROOT and STATUS set; sets STATUS=1 and prints DRIFT for each line that is gone.

ANCHORS=(
	"app/lib/methods/videoThumbnail.ts|type TPendingEntry = { state: 'pending'; settled: Promise<void>; onScreenChecks: (() => boolean)[] };"
	"app/lib/methods/videoThumbnail.ts|entry.onScreenChecks.push(isOnScreen);"
	"app/lib/methods/videoThumbnail.ts|const onScreenChecks = [isOnScreen];"
	"app/lib/methods/videoThumbnail.ts|const isAnyRequesterOnScreen = () => onScreenChecks.some(check => check());"
	"app/lib/methods/videoThumbnail.ts|const isFrameOnDisk = (frameUri: string) => new File(frameUri).exists;"
	"app/lib/methods/videoThumbnail.ts|if (entry?.state === 'ready' && isFrameOnDisk(entry.uri)) {"
	"app/lib/methods/videoThumbnail.ts|if (entry?.state === 'pending') {"
	"app/lib/methods/videoThumbnail.ts|return entry.settled;"
	"app/lib/methods/videoThumbnail.ts|return Promise.resolve();"
	"app/lib/methods/videoThumbnail.ts|const requestGeneration = cacheGeneration;"
	"app/lib/methods/videoThumbnail.ts|const isCurrentRequest = () => requestGeneration === cacheGeneration;"
	"app/lib/methods/videoThumbnail.ts|export const loadVideoThumbnail = (videoUri: string, isOnScreen: () => boolean = isNotOnScreen): Promise<void> => {"
	"app/lib/methods/videoThumbnail.ts|const previousFailure = entry?.state === 'failed' ? entry : undefined;"
	"app/lib/methods/videoThumbnail.ts|const settled = resolveThumbnail(videoUri, isCurrentRequest, isAnyRequesterOnScreen, previousFailure)"
	"app/lib/methods/videoThumbnail.ts|return previousFailure ?? { state: 'failed', videoVersion: null };"
	"app/lib/methods/videoThumbnail.ts|if (settledEntry && isCurrentRequest()) {"
	"app/lib/methods/videoThumbnail.ts|setEntry(videoUri, settledEntry);"
	"app/lib/methods/videoThumbnail.ts|const pendingEntry: TPendingEntry = { state: 'pending', settled, onScreenChecks };"
	"app/lib/methods/videoThumbnail.ts|setEntry(videoUri, pendingEntry);"
	"app/lib/methods/videoThumbnail.ts|entries.set(videoUri, pendingEntry);"
	"app/lib/methods/videoThumbnail.ts|return settled;"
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
	"app/lib/methods/videoThumbnail.ts|[FileSystem.documentDirectory, FileSystem.cacheDirectory].some(directory => directory && videoUri.startsWith(directory));"
	"app/lib/methods/videoThumbnail.ts|? \`\${videoUri}.thumbnail.jpg\`"
	"app/lib/methods/videoThumbnail.ts|: \`\${FileSystem.cacheDirectory}\${sha256(videoUri)}.thumbnail.jpg\`;"
	"app/lib/methods/videoThumbnail.ts|const { uri } = await getThumbnailAsync(videoUri, { time: 0, quality: THUMBNAIL_QUALITY });"
	"app/lib/methods/videoThumbnail.ts|await FileSystem.moveAsync({ from: uri, to: thumbnailPath });"
	"app/lib/methods/handleMediaDownload.ts|await Encryption.addFileToDecryptFileQueue(messageId, result.uri, encryption, originalChecksum);"
	"app/lib/hooks/useLocalVideoThumbnail.ts|const thumbnailUri = useSyncExternalStore(subscribeToVideoThumbnails, () =>"
	"app/lib/hooks/useLocalVideoThumbnail.ts|localVideoUri ? getCachedVideoThumbnail(localVideoUri) : null"
	"app/lib/hooks/useLocalVideoThumbnail.ts|const isOnScreenNow = useEffectEvent(isOnScreen);"
	"app/containers/message/hooks/useVideoThumbnail.ts|useLocalVideoThumbnail(localVideoUri, () => isMessageOnScreen(messageId));"
	"app/lib/hooks/useLocalVideoThumbnail.ts|loadVideoThumbnail(localVideoUri, () => isOnScreenNow());"
	"app/lib/hooks/useLocalVideoThumbnail.ts|}, [localVideoUri]);"
	"app/containers/Thumbs.tsx|const isShownFirst = () => true;"
	"app/containers/Thumbs.tsx|const isPlayableVideo = (mime?: string) => !!mime?.startsWith('video/') && isPlayableVideoType(mime);"
	"app/containers/Thumbs.tsx|const videoThumbnailUri = useLocalVideoThumbnail(isPlayableVideo(mime) ? toFileUri(path) : null, isShownFirst);"
	"app/lib/methods/messagesOnScreen.ts|export const isMessageOnScreen = (messageId: string) => [...onScreenChecksByList].some(isOnScreen => isOnScreen(messageId));"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|() => trackMessagesOnScreen(messageId => onScreenRowKeys.has(getRowKey(messageId))),"
	"app/views/RoomView/List/hooks/useRowKeys.ts|const getRowKey = useCallback((messageId: string) => rowKeys.get(messageId) ?? messageId, [rowKeys]);"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|onScreenRowKeys.clear();"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|if (isViewable) {"
	"app/views/RoomView/List/hooks/useMessagesOnScreen.ts|onScreenRowKeys.add(key);"
	"app/views/RoomView/List/components/List.tsx|const [viewabilityConfigCallbackPairs] = useState(() => [...floatingDateViewabilityPairs, messagesOnScreenViewabilityPair]);"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const localUri = currentFile.title_link && isLocalFileUri(currentFile.title_link) ? currentFile.title_link : null;"
	"app/lib/methods/helpers/formatAttachmentUrl.ts|export const isLocalFileUri = (uri: string): boolean => uri.startsWith('file://') || uri.startsWith('content://');"
	"app/containers/message/components/Attachments/Video.tsx|const isPlayable = (file: IAttachment) => isPlayableVideoType(file.video_type);"
	"app/lib/methods/helpers/isPlayableVideoType.ts|export const isPlayableVideoType = (type: string | undefined): boolean => !type || PLAYABLE_VIDEO_TYPES.includes(type);"
	"app/containers/message/components/Attachments/Video.tsx|localUri && status === 'downloaded' && !encrypted && isPlayable(file) ? localUri : null;"
	"app/containers/message/components/Attachments/Video.tsx|const messageId = useMessageId();"
	"app/containers/message/components/Attachments/Video.tsx|const thumbnailUri = useVideoThumbnail(getThumbnailSource({ status, encrypted, file, localUri }), messageId);"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isEncrypted = currentFile.e2e === 'pending';"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|fileOverrides: { ...state.fileOverrides, title_link: action.uri }"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (result?.exists && !isEncrypted) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isCached = await checkCache();"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isPendingUpload = !!originalUrl && isLocalFileUri(originalUrl);"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (isSourceReady) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|isSourceReady: !!cachedUri || isPendingUpload,"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const currentFile = isPendingUpload ? { ...file, title_link: url } : { ...file, ...fileOverrides };"
	"app/lib/methods/handleMediaDownload.ts|downloadQueue[downloadKey] = FileSystem.createDownloadResumable(downloadUrl, path, {"
	"app/lib/methods/handleMediaDownload.ts|const file = await getFileInfoAsync(filePath);"
	"app/lib/methods/handleMediaDownload.ts|await FileSystem.deleteAsync(path, { idempotent: true });"
	"app/lib/methods/helpers/toFileUri.ts|export const toFileUri = (path: string): string => (path.startsWith('/') ? \`file://\${path}\` : path);"
	"app/views/RoomView/List/uploadToTempMessage.ts|const uri = toFileUri(upload.path);"
	"app/lib/methods/sendFileMessage/performUpload.ts|mediaCacheSeed = seedsMediaCache ? startSeedingSentMediaCache({ fileInfo, server }) : null;"
	"app/lib/methods/sendFileMessage/performUpload.ts|mediaCacheSeed && uploadedFile?.url"
	"app/lib/methods/sendFileMessage/performUpload.ts|? await mediaCacheSeed.place({ fileUrl: uploadedFile.url, user }).catch(error => {"
	"app/lib/methods/sendFileMessage/performUpload.ts|mediaCacheSeed?.discard().catch(log);"
	"app/lib/methods/sendFileMessage/performUpload.ts|await saveUploadedFile(uploadRecord, { fileId: uploadedFile._id, cachedFileUri }).catch(log);"
	"app/views/RoomView/List/uploadToTempMessage.ts|...(upload.cachedFileUri ? { title_link: upload.cachedFileUri } : {})"
	"app/lib/methods/sendFileMessage/sendFileMessageV2.ts|getUploadedFile: ({ file: uploadedFile }) => (fileContent ? { _id: uploadedFile._id } : uploadedFile),"
	"app/lib/methods/sendFileMessage/sendFileMessageV2.ts|seedsMediaCache: !fileContent,"
	"app/lib/methods/sendFileMessage/sendFileMessage.ts|seedsMediaCache: false,"
	"app/lib/methods/sendFileMessage/sendFileMessage.ts|getUploadedFile: ({ message }) => (message?.file ? { _id: message.file._id } : undefined),"
	"app/lib/methods/sendFileMessage/seedSentMediaCache.ts|urlToCache: formatAttachmentUrl(fileUrl, user.id ?? '', user.token ?? '', server),"
	"app/lib/methods/handleMediaDownload.ts|await new File(sourceUri).copy(stagedFile, { overwrite: true });"
	"app/lib/methods/sendFileMessage/seedSentMediaCache.ts|stagedUri: await staging,"
	"app/lib/methods/handleMediaDownload.ts|await new File(stagedUri).move(new File(filePath), { overwrite: true });"
	"app/lib/methods/handleMediaDownload.ts|return new File(filePath).exists ? filePath : null;"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|isPendingUpload || file.e2e === 'pending' || isImageBase64(url)"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|status: cachedUri || isPendingUpload ? 'downloaded' : 'to-download',"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (trackedOriginalUrl !== originalUrl) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|dispatch({ type: 'source_changed', originalUrl, cachedUri: lookUpCachedUri(), isPendingUpload });"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|fileOverrides: cachedUri ? { title_link: cachedUri } : null"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|return startMediaState(action.originalUrl, action.cachedUri, action.isPendingUpload);"
	"app/lib/methods/videoThumbnail.ts|if (source?.state !== 'ready' || !isFrameOnDisk(source.uri) || entries.has(toVideoUri)) {"
	"app/lib/methods/videoThumbnail.ts|await FileSystem.copyAsync({ from: source.uri, to: thumbnailPath });"
	"app/lib/methods/videoThumbnail.ts|if (requestGeneration === cacheGeneration && !entries.has(toVideoUri)) {"
	"app/lib/methods/sendFileMessage/seedSentMediaCache.ts|await copyVideoThumbnail(pickedFileUri, cachedFileUri).catch(log);"
	"app/lib/methods/videoThumbnail.ts|setEntry(toVideoUri, { state: 'ready', uri: source.uri });"
	"app/views/RoomView/List/uploadToTempMessage.ts|return { ...base, video_url: uri, video_type: upload.type, video_size: upload.size };"
	"app/lib/methods/sendFileMessage/performUpload.ts|const isShownFirst = () => true;"
	"app/lib/methods/sendFileMessage/performUpload.ts|if (getMediaTypeFromMimeType(fileInfo.type) !== 'video' || !isPlayableVideoType(fileInfo.type)) {"
	"app/lib/methods/sendFileMessage/performUpload.ts|await loadVideoThumbnail(toFileUri(fileInfo.path), isShownFirst);"
	"app/lib/methods/sendFileMessage/performUpload.ts|await makeVideoThumbnail(fileInfo);"
	"app/lib/methods/sendFileMessage/sendFileMessageV2.ts|const { file, getContent, fileContent } = await Encryption.encryptFile(rid, fileInfo);"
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

	if ! grep -A1 -F "const pendingEntry: TPendingEntry" "$REPO_ROOT/app/lib/methods/videoThumbnail.ts" | grep -qF "if (entry?.state === 'ready') {" ||
		! grep -A1 -F "if (entry?.state === 'ready') {" "$REPO_ROOT/app/lib/methods/videoThumbnail.ts" | grep -qF "setEntry(videoUri, pendingEntry);"; then
		echo "DRIFT app/lib/methods/videoThumbnail.ts: loadVideoThumbnail no longer replaces a ready entry whose frame file is gone through setEntry"
		STATUS=1
	fi

	local upload="$REPO_ROOT/app/lib/methods/sendFileMessage/performUpload.ts"
	if ! grep -A1 -F "await makeVideoThumbnail(fileInfo);" "$upload" | grep -qF "uploadRecord = await createUploadRecord("; then
		echo "DRIFT app/lib/methods/sendFileMessage/performUpload.ts no longer makes the video thumbnail right before createUploadRecord"
		STATUS=1
	fi

	local hook="$REPO_ROOT/app/containers/message/hooks/useMediaAutoDownload.tsx"
	local guard_line call_line
	guard_line=$(grep -nF "if (isSourceReady) {" "$hook" | head -1 | cut -d: -f1)
	call_line=$(grep -nE "^[[:space:]]+handleCache\(\);" "$hook" | head -1 | cut -d: -f1)
	if ! grep -A1 -F "if (isSourceReady) {" "$hook" | grep -qF "return;" || [ -z "$guard_line" ] || [ -z "$call_line" ] || [ "$guard_line" -gt "$call_line" ]; then
		echo "DRIFT app/containers/message/hooks/useMediaAutoDownload.tsx: a pending upload no longer skips the cache check and the download"
		STATUS=1
	fi
}
