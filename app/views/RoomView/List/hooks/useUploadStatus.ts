import { useMemo } from 'react';
import { map } from 'rxjs/operators';

import { type IUploadStatus } from '~/containers/message/components/UploadStatus';
import { type TUploadModel } from '~/definitions/IUpload';
import { useObservable } from '~/lib/hooks/useObservable';
import { useUploadActions } from './useUploadActions';

const readProgress = (upload: TUploadModel) => upload.progress ?? 0;

export const useUploadStatus = (upload: TUploadModel | undefined, rid: string): IUploadStatus | null => {
	const progressObservable = useMemo(() => upload?.observe().pipe(map(record => readProgress(record as TUploadModel))), [upload]);
	const observedProgress = useObservable(progressObservable);
	const { cancel, retry } = useUploadActions(upload, rid);
	const error = !!upload?.error;

	return useMemo(() => {
		if (!upload) {
			return null;
		}
		return { progress: observedProgress ?? readProgress(upload), error, onCancel: cancel, onRetry: retry };
	}, [upload, observedProgress, error, cancel, retry]);
};
