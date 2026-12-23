import { type RefObject, useEffect, useState } from 'react';

import { type IShareAttachment } from '~/definitions/IAttachment';
import { useMessageActionKind, useMessageActionStoreApi } from '~/containers/message/stores/MessageActionStore';
import { useDraftLoaded, useMessageComposerApi, useRecordingAudio } from '../context';
import { type IComposerInput } from '../interfaces';

interface IUnsavedSend {
	attachments: IShareAttachment[];
	text?: string;
	quotedMessageIds: string[];
}

export const useReturnUnsavedAttachments = (composerInputRef: RefObject<IComposerInput>) => {
	const [unsavedSends, setUnsavedSends] = useState<IUnsavedSend[]>([]);
	const { addAttachments } = useMessageComposerApi();
	const recordingAudio = useRecordingAudio();
	const draftLoaded = useDraftLoaded();
	const actionKind = useMessageActionKind();
	const messageActionStore = useMessageActionStoreApi();
	const isComposerBusy = recordingAudio || !draftLoaded || actionKind === 'edit' || actionKind === 'react';

	useEffect(() => {
		if (isComposerBusy || !unsavedSends.length) {
			return;
		}
		unsavedSends.forEach(({ attachments, text, quotedMessageIds }) => {
			addAttachments(attachments);
			const { getText, setInput } = composerInputRef.current;
			if (text && (attachments.length || !getText())) {
				setInput([getText(), text].filter(Boolean).join('\n'));
			}
			quotedMessageIds.forEach(messageActionStore.getState().actions.requestQuote);
		});
		setUnsavedSends([]);
	}, [isComposerBusy, unsavedSends, addAttachments, composerInputRef, messageActionStore]);

	return (unsavedSend: IUnsavedSend) => setUnsavedSends(sends => [...sends, unsavedSend]);
};
