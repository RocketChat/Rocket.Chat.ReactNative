import { useCallback } from 'react';

import { type TSendFileMessageFileInfo, type TUploadModel } from '~/definitions/IUpload';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import log from '~/lib/methods/helpers/log';
import { sendFileMessage } from '~/lib/methods/sendFileMessage';
import { cancelUpload } from '~/lib/methods/sendFileMessage/utils';
import { getUserSelector } from '~/selectors/login';

export const useUploadActions = (upload: TUploadModel | undefined, rid: string) => {
	const user = useAppSelector(getUserSelector);
	const server = useAppSelector(state => state.server.server);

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
		sendFileMessage(rid, upload.asPlain() as TSendFileMessageFileInfo, upload.tmid, server, user, true).catch(log);
	}, [upload, rid, server, user]);

	return { cancel, retry };
};
