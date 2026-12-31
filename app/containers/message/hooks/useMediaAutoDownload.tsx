import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { type IAttachment } from '~/definitions/IAttachment';
import { type IUserMessage } from '~/definitions/IMessage';
import { Encryption } from '~/lib/encryption';
import { useLiveRef } from '~/lib/hooks/useLiveRef';
import { isImageBase64 } from '~/lib/methods/isImageBase64';
import { fetchAutoDownloadEnabled } from '~/lib/methods/autoDownloadPreference';
import {
	cancelDownload,
	downloadMediaFile,
	getMediaCache,
	isDownloadActive,
	type MediaTypes,
	type TDownloadState
} from '~/lib/methods/handleMediaDownload';
import { emitter } from '~/lib/methods/helpers/emitter';
import { formatAttachmentUrl } from '~/lib/methods/helpers/formatAttachmentUrl';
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

// The server sends a downsized copy in image_url and keeps the full-size file in title_link.
// Once the full-size file is cached locally title_link is a file:// path and is used as is.
const isImageThumbnail = (file: IAttachment): boolean =>
	!!file.image_url && !!file.title_link && !file.title_link.startsWith('file://') && file.title_link !== file.image_url;

export type TDownloadEvent = 'download_started' | 'download_succeeded' | 'download_failed' | 'download_canceled' | 'cache_hit';

export const downloadStatusReducer = (state: TDownloadState, event: TDownloadEvent): TDownloadState => {
	switch (event) {
		case 'download_started':
			return 'loading';
		case 'download_succeeded':
		case 'cache_hit':
			return 'downloaded';
		case 'download_failed':
		case 'download_canceled':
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
	const [status, dispatchDownloadEvent] = useReducer(downloadStatusReducer, 'to-download');
	const [fileOverrides, setFileOverrides] = useState<Partial<IAttachment> | null>(null);
	const currentFile = fileOverrides ? { ...file, ...fileOverrides } : file;
	const originalUrl = getOriginalURL(file);
	const isThumbnail = isImageThumbnail(file);
	const url = formatAttachmentUrl(
		(isThumbnail ? file.image_url : file.title_link) || getFileProperty(currentFile, fileType, 'url'),
		user.id,
		user.token,
		baseUrl,
		originalUrl
	);
	const isEncrypted = currentFile.e2e === 'pending';
	const needsChecksum = isEncrypted || (!!file.encryption && currentFile.e2e !== 'done');
	const cacheCheck = useRef<Promise<boolean>>(Promise.resolve(false));
	const isMounted = useRef(true);
	const hasTriedDownload = useRef(false);
	const latestDownload = useRef(0);

	const resumeDownload = () => {
		if (!isMounted.current) {
			return;
		}
		hasTriedDownload.current = true;
		latestDownload.current += 1;
		dispatchDownloadEvent('download_started');
		emitter.off(`downloadMedia${url}`, onDownloadEvent);
		emitter.on(`downloadMedia${url}`, onDownloadEvent);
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
		hasTriedDownload.current = true;
		const thisDownload = ++latestDownload.current;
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
			if (thisDownload !== latestDownload.current) {
				return;
			}
			setDecrypted();
			updateCurrentFile(uri);
		} catch (e) {
			if (thisDownload === latestDownload.current) {
				dispatchDownloadEvent('download_failed');
			}
		}
	};

	const updateCurrentFile = (uri: string) => {
		// A thumbnail must not replace title_link, which the full-size preview still needs
		if (!isThumbnail) {
			setFileOverrides(prev => ({ ...prev, title_link: uri }));
		}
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
		if (!result?.exists) {
			return false;
		}
		if (!needsChecksum) {
			updateCurrentFile(result.uri);
			return true;
		}
		const checksum = file.hashes?.sha256;
		if (!checksum || isDownloadActive(url) || !(await Encryption.fileMatchesChecksum(result.uri, checksum))) {
			return false;
		}
		setDecrypted();
		updateCurrentFile(result.uri);
		return true;
	};

	const downloadMediaListener = (uri: string) => {
		if (!uri) {
			dispatchDownloadEvent('download_failed');
			return;
		}
		if (file.encryption && file.hashes?.sha256) {
			setDecrypted();
		}
		updateCurrentFile(uri);
	};
	const latestDownloadListener = useLiveRef(downloadMediaListener);
	const onDownloadEvent = useCallback((uri: string) => latestDownloadListener.current(uri), [latestDownloadListener]);

	useEffect(() => {
		isMounted.current = true;
		const handleCache = async () => {
			if (url) {
				cacheCheck.current = checkCache();
				if (await cacheCheck.current) {
					return;
				}
				if (isDownloadActive(url)) {
					resumeDownload();
					return;
				}
				await tryAutoDownload();
			}
		};
		if (fileType === 'image' && isImageBase64(url)) {
			dispatchDownloadEvent('cache_hit');
		} else {
			handleCache();
		}

		return () => {
			isMounted.current = false;
			emitter.off(`downloadMedia${url}`, onDownloadEvent);
		};
	}, []);

	const downloadAfterCacheCheck = async () => {
		cacheCheck.current = cacheCheck.current.then(
			isCached => isCached || ((!hasTriedDownload.current || needsChecksum) && checkCache())
		);
		if (await cacheCheck.current) {
			return;
		}
		if (isDownloadActive(url)) {
			resumeDownload();
			return;
		}
		await download();
	};

	const onPress = () => {
		if (status === 'loading') {
			cancelDownload(url);
			dispatchDownloadEvent('download_canceled');
			return;
		}
		if (status === 'to-download') {
			downloadAfterCacheCheck();
			return;
		}
		if (!showAttachment || !currentFile.title_link || isEncrypted) {
			return;
		}
		showAttachment(currentFile);
	};

	const fileUri = status === 'downloaded' && file.encryption && currentFile.title_link ? currentFile.title_link : url;

	return {
		status,
		url,
		fileUri,
		onPress,
		currentFile,
		isEncrypted
	};
};
