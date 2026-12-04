import { useMemo } from 'react';

import { type TUploadModel } from '~/definitions/IUpload';
import { useUploadAuthor } from '../components/PendingUpload';
import { uploadToTempMessage } from '../uploadToTempMessage';
import { useUploads } from './useUploads';

const NO_UPLOADS: TUploadModel[] = [];

export const usePendingUploads = (params: { rid: string; tmid?: string; showMessageInMainThread: boolean }) => {
	const observedUploads = useUploads(params);
	const author = useUploadAuthor();
	const uploads = observedUploads ?? NO_UPLOADS;

	return useMemo(
		() => ({
			isLoaded: observedUploads !== null,
			pendingMessages: {
				sending: uploads.filter(upload => !upload.error).map(upload => uploadToTempMessage(upload, author)),
				failed: uploads.filter(upload => upload.error).map(upload => uploadToTempMessage(upload, author))
			},
			uploadsById: new Map(uploads.map(upload => [upload.id, upload]))
		}),
		[observedUploads, uploads, author]
	);
};
