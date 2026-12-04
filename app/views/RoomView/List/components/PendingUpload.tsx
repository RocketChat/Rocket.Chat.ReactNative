import { memo, useMemo } from 'react';
import { shallowEqual } from 'react-redux';

import Message from '~/containers/message';
import { UploadStatusProvider } from '~/containers/message/components/UploadStatus';
import { type IUserMessage, type TAnyMessageModel } from '~/definitions/IMessage';
import { type TUploadModel } from '~/definitions/IUpload';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { getUserSelector } from '~/selectors/login';
import { useUploadActions } from '../hooks/useUploadActions';
import { useUploadStatus } from '../hooks/useUploadStatus';

export const useUploadAuthor = (): IUserMessage =>
	useAppSelector(state => {
		const { id, username, name } = getUserSelector(state);
		return { _id: id, username, name };
	}, shallowEqual);

interface IPendingUploadProps {
	upload: TUploadModel;
	rid: string;
	message: TAnyMessageModel;
	previousItem?: TAnyMessageModel;
}

export const PendingUpload = memo(function PendingUpload({ upload, rid, message, previousItem }: IPendingUploadProps) {
	const { progress, error } = useUploadStatus(upload);
	const { cancel, retry } = useUploadActions(upload, rid);
	const status = useMemo(() => ({ progress, error, onCancel: cancel, onRetry: retry }), [progress, error, cancel, retry]);

	return (
		<UploadStatusProvider value={status}>
			<Message item={message} previousItem={previousItem} withSeparators />
		</UploadStatusProvider>
	);
});
