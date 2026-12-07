# Sourced by check.sh and mutants.sh: greps the covered files for the lines the model mirrors.
# Needs REPO_ROOT and STATUS set; sets STATUS=1 and prints DRIFT for each line that is gone.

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
	"app/lib/methods/videoThumbnail.ts|[FileSystem.documentDirectory, FileSystem.cacheDirectory].some(directory => directory && videoUri.startsWith(directory));"
	"app/lib/methods/videoThumbnail.ts|? \`\${videoUri}.thumbnail.jpg\`"
	"app/lib/methods/videoThumbnail.ts|: \`\${FileSystem.cacheDirectory}\${sha256(videoUri)}.thumbnail.jpg\`;"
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
	"app/containers/message/components/Attachments/Video.tsx|if (!localUri || !isLocalFileUri(localUri)) {"
	"app/lib/methods/helpers/formatAttachmentUrl.ts|export const isLocalFileUri = (uri: string): boolean => uri.startsWith('file://') || uri.startsWith('content://');"
	"app/containers/message/components/Attachments/Video.tsx|const isPlayable = (file: IAttachment) => !file.video_type || SUPPORTED_TYPES.includes(file.video_type);"
	"app/containers/message/components/Attachments/Video.tsx|return status === 'downloaded' && !encrypted && isPlayable(file) ? localUri : null;"
	"app/containers/message/components/Attachments/Video.tsx|const messageId = useMessageId();"
	"app/containers/message/components/Attachments/Video.tsx|const thumbnailUri = useVideoThumbnail(getThumbnailSource({ status, encrypted, file }), messageId);"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isEncrypted = currentFile.e2e === 'pending';"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|setFileOverrides(prev => ({ ...prev, title_link: uri }));"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (result?.exists && !isEncrypted) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isCached = await checkCache();"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isPendingUpload = !!originalUrl && isLocalFileUri(originalUrl);"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (isSourceReady) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const isSourceReady = !!source.cachedUri || isPendingUpload;"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|const currentFile = isPendingUpload ? { ...file, title_link: url } : { ...file, ...fileOverrides };"
	"app/lib/methods/handleMediaDownload.ts|downloadQueue[downloadKey] = FileSystem.createDownloadResumable(downloadUrl, path, {"
	"app/lib/methods/handleMediaDownload.ts|const file = await getFileInfoAsync(filePath);"
	"app/lib/methods/handleMediaDownload.ts|await FileSystem.deleteAsync(path, { idempotent: true });"
	"app/lib/methods/helpers/formatAttachmentUrl.ts|export const toFileUri = (path: string): string => (path.startsWith('/') ? \`file://\${path}\` : path);"
	"app/views/RoomView/List/uploadToTempMessage.ts|const uri = toFileUri(upload.path);"
	"app/lib/methods/sendFileMessage/performUpload.ts|!isEncrypted && uploadedFile.url"
	"app/lib/methods/sendFileMessage/performUpload.ts|? await seedSentMediaCache({ fileInfo, fileUrl: uploadedFile.url, server, user }).catch(error => {"
	"app/lib/methods/sendFileMessage/performUpload.ts|await saveUploadedFile(record, { fileId: uploadedFile._id, cachedFileUri });"
	"app/views/RoomView/List/uploadToTempMessage.ts|...(upload.cachedFileUri ? { title_link: upload.cachedFileUri } : {})"
	"app/lib/methods/sendFileMessage/sendFileMessageV2.ts|isEncrypted: !!fileContent,"
	"app/lib/methods/sendFileMessage/sendFileMessage.ts|getUploadedFile: ({ message }) => (message?.file ? { _id: message.file._id } : undefined),"
	"app/lib/methods/sendFileMessage/seedSentMediaCache.ts|urlToCache: formatAttachmentUrl(fileUrl, user.id ?? '', user.token ?? '', server),"
	"app/lib/methods/handleMediaDownload.ts|await new File(sourceUri).copy(partialFile, { overwrite: true });"
	"app/lib/methods/handleMediaDownload.ts|await partialFile.move(new File(filePath), { overwrite: true });"
	"app/lib/methods/handleMediaDownload.ts|return new File(filePath).exists ? filePath : null;"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|isPendingUpload || file.e2e === 'pending' || isImageBase64(url)"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|source.cachedUri || isPendingUpload ? 'downloaded' : 'to-download'"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|if (source.originalUrl !== originalUrl) {"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|dispatchDownloadEvent(cachedUri || isPendingUpload ? 'cache_hit' : 'source_changed');"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|source.cachedUri ? { title_link: source.cachedUri } : null"
	"app/containers/message/hooks/useMediaAutoDownload.tsx|setFileOverrides(cachedUri ? { title_link: cachedUri } : null);"
	"app/lib/methods/videoThumbnail.ts|if (source?.state !== 'ready' || entries.has(toVideoUri)) {"
	"app/lib/methods/videoThumbnail.ts|if (requestGeneration === cacheGeneration && !entries.has(toVideoUri)) {"
	"app/lib/methods/sendFileMessage/seedSentMediaCache.ts|await copyVideoThumbnail(pickedFileUri, cachedFileUri);"
	"app/lib/methods/videoThumbnail.ts|setEntry(toVideoUri, { state: 'ready', uri: source.uri });"
	"app/views/RoomView/List/uploadToTempMessage.ts|return { ...base, video_url: uri, video_type: upload.type, video_size: upload.size };"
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

	if ! grep -A1 -F "if (isSourceReady) {" "$REPO_ROOT/app/containers/message/hooks/useMediaAutoDownload.tsx" | grep -qF "return;"; then
		echo "DRIFT app/containers/message/hooks/useMediaAutoDownload.tsx: a pending upload no longer skips the cache check and the download"
		STATUS=1
	fi
}
