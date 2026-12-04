import { useCallback } from 'react';

import { type TSendFileMessageFileInfo, type TUploadModel } from '~/definitions/IUpload';
import database from '~/lib/database';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import log from '~/lib/methods/helpers/log';
import { sendFileMessage } from '~/lib/methods/sendFileMessage';
import { cancelUpload } from '~/lib/methods/sendFileMessage/utils';
import { getUserSelector } from '~/selectors/login';

export const useUploadActions = (upload: TUploadModel, rid: string) => {
	const user = useAppSelector(getUserSelector);
	const server = useAppSelector(state => state.server.server);

	const cancel = useCallback(() => {
		cancelUpload(upload, rid).catch(log);
	}, [upload, rid]);

	const retry = useCallback(async () => {
		try {
			await database.active.write(async () => {
				await upload.update(u => {
					u.error = false;
					u.progress = 0;
				});
			});
			await sendFileMessage(rid, upload.asPlain() as TSendFileMessageFileInfo, upload.tmid, server, user, true);
		} catch (e) {
			log(e);
		}
	}, [upload, rid, server, user]);

	return { cancel, retry };
};
