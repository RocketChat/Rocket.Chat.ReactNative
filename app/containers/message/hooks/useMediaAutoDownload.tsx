import { useEffect, useReducer, useState } from 'react';

import { type IAttachment } from '~/definitions/IAttachment';
import { type IUserMessage } from '~/definitions/IMessage';
import { isImageBase64 } from '~/lib/methods/isImageBase64';
import { fetchAutoDownloadEnabled } from '~/lib/methods/autoDownloadPreference';
import {
	cancelDownload,
	downloadMediaFile,
	getCachedMediaUri,
	getMediaCache,
	isDownloadActive,
	type MediaTypes,
	type TDownloadState
} from '~/lib/methods/handleMediaDownload';
import { emitter } from '~/lib/methods/helpers/emitter';
import { formatAttachmentUrl, isLocalFileUri } from '~/lib/methods/helpers/formatAttachmentUrl';
import { useBaseUrl, useMessageUser } from '../stores/MessageRoomStore';
import { useMessageId } from '../stores/MessageStore';

const getFileType = (file: IAttachment): MediaTypes | null => {
	if (file.image_url) {
		return 'image';
	}
	if (file.video_url) {
		return 'video';
	}
	if (file.audio_url) {
		return 'audio';
	}
	return null;
};

const getFileProperty = (file: IAttachment, fileType: MediaTypes, property: 'url' | 'type') => {
	if (fileType && file[`${fileType}_${property}`]) {
		return file[`${fileType}_${property}`];
	}
};

const getOriginalURL = (file: IAttachment): string | null => {
	if (file.image_url) {
		return file.image_url;
	}
	if (file.video_url) {
		return file.video_url;
	}
	if (file.audio_url) {
		return file.audio_url;
	}
	return null;
};

export type TDownloadEvent =
	| 'download_started'
	| 'download_succeeded'
	| 'download_failed'
	| 'download_canceled'
	| 'cache_hit'
	| 'source_changed';

export const downloadStatusReducer = (state: TDownloadState, event: TDownloadEvent): TDownloadState => {
	switch (event) {
		case 'download_started':
			return 'loading';
		case 'download_succeeded':
		case 'cache_hit':
			return 'downloaded';
		case 'download_failed':
		case 'download_canceled':
		case 'source_changed':
			return 'to-download';
		default:
			return state;
	}
};

export const useMediaAutoDownload = ({
	file,
	author,
	showAttachment
}: {
	file: IAttachment;
	author?: IUserMessage;
	showAttachment?: (file: IAttachment) => void;
}) => {
	const fileType = getFileType(file) ?? 'image';
	const id = useMessageId();
	const baseUrl = useBaseUrl();
	const user = useMessageUser();
	const originalUrl = getOriginalURL(file);
	const url = formatAttachmentUrl(
		file.title_link || getFileProperty(file, fileType, 'url'),
		user.id,
		user.token,
		baseUrl,
		originalUrl
	);
	const isPendingUpload = !!originalUrl && isLocalFileUri(originalUrl);
	const lookUpCachedUri = () =>
		isPendingUpload || file.e2e === 'pending' || isImageBase64(url)
			? null
			: getCachedMediaUri({ type: fileType, mimeType: getFileProperty(file, fileType, 'type'), urlToCache: url });
	const [source, setSource] = useState(() => ({ originalUrl, cachedUri: lookUpCachedUri() }));
	const [status, dispatchDownloadEvent] = useReducer(
		downloadStatusReducer,
		source.cachedUri || isPendingUpload ? 'downloaded' : 'to-download'
	);
	const [fileOverrides, setFileOverrides] = useState<Partial<IAttachment> | null>(
		source.cachedUri ? { title_link: source.cachedUri } : null
	);
	if (source.originalUrl !== originalUrl) {
		const cachedUri = lookUpCachedUri();
		setSource({ originalUrl, cachedUri });
		setFileOverrides(cachedUri ? { title_link: cachedUri } : null);
		dispatchDownloadEvent(cachedUri || isPendingUpload ? 'cache_hit' : 'source_changed');
	}
	const isSourceReady = !!source.cachedUri || isPendingUpload;
	const currentFile = isPendingUpload ? { ...file, title_link: url } : { ...file, ...fileOverrides };
	const isEncrypted = currentFile.e2e === 'pending';

	const resumeDownload = () => {
		dispatchDownloadEvent('download_started');
		emitter.on(`downloadMedia${url}`, downloadMediaListener);
	};

	const tryAutoDownload = async () => {
		const isCurrentUserAuthor = author?._id === user.id;
		const isAutoDownloadEnabled = fetchAutoDownloadEnabled(`${fileType}PreferenceDownload`);
		if (isAutoDownloadEnabled || isCurrentUserAuthor) {
			await download();
		}
	};

	const download = async () => {
		const mimeType = getFileProperty(currentFile, fileType, 'type');
		const originalChecksum = file.hashes?.sha256;
		try {
			dispatchDownloadEvent('download_started');
			const uri = await downloadMediaFile({
				messageId: id,
				downloadUrl: url,
				type: fileType,
				mimeType,
				encryption: file.encryption,
				originalChecksum
			});
			setDecrypted();
			updateCurrentFile(uri);
		} catch (e) {
			dispatchDownloadEvent('download_failed');
		}
	};

	const updateCurrentFile = (uri: string) => {
		setFileOverrides(prev => ({ ...prev, title_link: uri }));
		dispatchDownloadEvent('download_succeeded');
	};

	const setDecrypted = () => {
		if (isEncrypted) {
			setFileOverrides(prev => ({ ...prev, e2e: 'done' }));
		}
	};

	const checkCache = async () => {
		const result = await getMediaCache({
			type: fileType,
			mimeType: getFileProperty(currentFile, fileType, 'type'),
			urlToCache: url
		});
		if (result?.exists && !isEncrypted) {
			updateCurrentFile(result.uri);
		}
		return result?.exists;
	};

	const downloadMediaListener = (uri: string) => {
		updateCurrentFile(uri);
	};

	useEffect(() => {
		const handleCache = async () => {
			if (url) {
				const isCached = await checkCache();
				if (isCached) {
					return;
				}
				if (isDownloadActive(url)) {
					resumeDownload();
					return;
				}
				await tryAutoDownload();
			}
		};
		if (isSourceReady) {
			return;
		}
		if (fileType === 'image' && isImageBase64(url)) {
			dispatchDownloadEvent('cache_hit');
		} else {
			handleCache();
		}

		return () => {
			emitter.off(`downloadMedia${url}`, downloadMediaListener);
		};
	}, [originalUrl, isSourceReady]);

	const onPress = () => {
		if (status === 'loading') {
			cancelDownload(url);
			dispatchDownloadEvent('download_canceled');
			return;
		}
		if (status === 'to-download') {
			download();
			return;
		}
		if (!showAttachment || !currentFile.title_link || isEncrypted) {
			return;
		}
		showAttachment(currentFile);
	};

	return {
		status,
		url,
		onPress,
		currentFile,
		isEncrypted
	};
};
