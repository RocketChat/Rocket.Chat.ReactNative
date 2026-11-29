import { type IPastedFile, type TPasteFilesEvent } from '~modules/paste-input';
import { type IShareAttachment } from '~/definitions/IAttachment';
import log from '~/lib/methods/helpers/log';
import { useMessageActionStoreApi } from '~/containers/message/stores/MessageActionStore';
import { useComposerRid, useComposerTmid } from '../ComposerStore';
import { useCanUploadFile } from './useCanUploadFile';
import { useChooseMedia } from './useChooseMedia';

const toShareAttachment = (file: IPastedFile): IShareAttachment => ({
	filename: file.fileName,
	path: file.uri,
	mime: file.type,
	size: file.fileSize
});

export const usePasteMedia = () => {
	const rid = useComposerRid();
	const tmid = useComposerTmid();
	const permissionToUpload = useCanUploadFile(rid);
	const messageActionStore = useMessageActionStoreApi();
	const { handleSelectedAttachments } = useChooseMedia({ rid, tmid, permissionToUpload });

	return ({ nativeEvent }: TPasteFilesEvent) => {
		const isEditingMessage = messageActionStore.getState().action?.kind === 'edit';
		if (isEditingMessage) {
			return;
		}
		handleSelectedAttachments(nativeEvent.files.map(toShareAttachment)).catch(log);
	};
};
