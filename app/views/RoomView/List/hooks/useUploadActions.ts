import { useCallback } from 'react';

import { type TSendFileMessageFileInfo, type TUploadModel } from '~/definitions/IUpload';
import log from '~/lib/methods/helpers/log';
import { sendFileMessage } from '~/lib/methods/sendFileMessage';
import { cancelUpload } from '~/lib/methods/sendFileMessage/utils';
import { store } from '~/lib/store/auxStore';
import { getUserSelector } from '~/selectors/login';

const retryUpload = (upload: TUploadModel, rid: string) => {
	const state = store.getState();
	return sendFileMessage(
		rid,
		upload.asPlain() as TSendFileMessageFileInfo,
		upload.tmid,
		state.server.server,
		getUserSelector(state),
		true
	);
};

export const useUploadActions = (upload: TUploadModel | undefined, rid: string) => {
	const cancel = useCallback(() => {
		if (!upload) {
			return;
		}
		cancelUpload(upload, rid).catch(log);
	}, [upload, rid]);

	const retry = useCallback(() => {
		if (!upload) {
			return;
		}
		retryUpload(upload, rid).catch(log);
	}, [upload, rid]);

	return { cancel, retry };
};
