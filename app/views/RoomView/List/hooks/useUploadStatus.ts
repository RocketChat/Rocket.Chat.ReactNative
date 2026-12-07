import { useMemo } from 'react';
import { map } from 'rxjs/operators';

import { type IUploadStatus } from '~/containers/message/components/UploadStatus';
import { type TSendFileMessageFileInfo, type TUploadModel } from '~/definitions/IUpload';
import { useObservable } from '~/lib/hooks/useObservable';
import log from '~/lib/methods/helpers/log';
import { sendFileMessage } from '~/lib/methods/sendFileMessage';
import { cancelUpload } from '~/lib/methods/sendFileMessage/utils';
import { store } from '~/lib/store/auxStore';
import { getUserSelector } from '~/selectors/login';

const readProgress = (upload: TUploadModel) => upload.progress ?? 0;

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

export const useUploadStatus = (upload: TUploadModel | undefined, rid: string): IUploadStatus | null => {
	const progressObservable = useMemo(() => upload?.observe().pipe(map(record => readProgress(record as TUploadModel))), [upload]);
	const observedProgress = useObservable(progressObservable);
	const error = !!upload?.error;

	return useMemo(() => {
		if (!upload) {
			return null;
		}
		return {
			progress: observedProgress ?? readProgress(upload),
			error,
			onCancel: () => cancelUpload(upload, rid).catch(log),
			onRetry: () => retryUpload(upload, rid).catch(log)
		};
	}, [upload, rid, observedProgress, error]);
};
