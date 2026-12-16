import { useEffect, useReducer, useState } from 'react';

import { type IAttachment } from '~/definitions/IAttachment';
import { type IUserMessage } from '~/definitions/IMessage';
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

const isLocalFile = (uri?: string | null) => !!uri?.startsWith('file://');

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
	const [localFile, setLocalFile] = useState<{ from: string | null; uri: string } | null>(null);
	const originalUrl = getOriginalURL(file);
	const localTitleLink = localFile && localFile.from === originalUrl ? localFile.uri : undefined;
	const currentFile =
		fileOverrides || localTitleLink ? { ...file, ...fileOverrides, title_link: localTitleLink ?? file.title_link } : file;
	const storedUrl = isLocalFile(file.title_link) ? undefined : file.title_link;
	const url = formatAttachmentUrl(
		storedUrl || getFileProperty(currentFile, fileType, 'url'),
		user.id,
		user.token,
		baseUrl,
		originalUrl
	);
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
		setLocalFile({ from: originalUrl, uri });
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
		if (fileType === 'image' && isImageBase64(url)) {
			dispatchDownloadEvent('cache_hit');
		} else {
			handleCache();
		}

		return () => {
			emitter.off(`downloadMedia${url}`, downloadMediaListener);
		};
	}, []);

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

	const fileUri = status === 'downloaded' && localTitleLink ? localTitleLink : url;

	return {
		status,
		url,
		fileUri,
		onPress,
		currentFile,
		isEncrypted
	};
};
