import { memo, useMemo } from 'react';
import { map } from 'rxjs/operators';

import Message from '~/containers/message';
import { UploadStatusContext } from '~/containers/message/components/UploadStatus';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { type TUploadModel } from '~/definitions/IUpload';
import { useObservable } from '~/lib/hooks/useObservable';
import { useUploadActions } from '../hooks/useUploadActions';

interface IPendingUploadProps {
	upload: TUploadModel;
	rid: string;
	message: TAnyMessageModel;
	previousItem?: TAnyMessageModel;
}

const readProgress = (upload: TUploadModel) => upload.progress ?? 0;

export const PendingUpload = memo(function PendingUpload({ upload, rid, message, previousItem }: IPendingUploadProps) {
	const progressObservable = useMemo(() => upload.observe().pipe(map(record => readProgress(record as TUploadModel))), [upload]);
	const progress = useObservable(progressObservable) ?? readProgress(upload);
	const { cancel, retry } = useUploadActions(upload, rid);
	const status = useMemo(
		() => ({ progress, error: !!upload.error, onCancel: cancel, onRetry: retry }),
		[progress, upload.error, cancel, retry]
	);

	return (
		<UploadStatusContext value={status}>
			<Message item={message} previousItem={previousItem} withSeparators />
		</UploadStatusContext>
	);
});
