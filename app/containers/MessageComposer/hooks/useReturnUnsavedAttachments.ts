import { type RefObject, useEffect, useState } from 'react';

import { type IShareAttachment } from '~/definitions/IAttachment';
import { useMessageActionKind, useMessageActionStoreApi } from '~/containers/message/stores/MessageActionStore';
import { useComposerAttachments, useDraftLoaded, useMessageComposerApi, useRecordingAudio } from '../context';
import { type IComposerInput } from '../interfaces';

const NATIVE_CLEAR_DURATION = 300;

interface IUnsavedSend {
	attachments: IShareAttachment[];
	text?: string;
	quotedMessageIds: string[];
	alsoSendThreadToChannel?: boolean;
}

export const useReturnUnsavedAttachments = (composerInputRef: RefObject<IComposerInput>) => {
	const [unsavedSends, setUnsavedSends] = useState<IUnsavedSend[]>([]);
	const { addAttachments, setAlsoSendThreadToChannel } = useMessageComposerApi();
	const composerAttachments = useComposerAttachments();
	const recordingAudio = useRecordingAudio();
	const draftLoaded = useDraftLoaded();
	const actionKind = useMessageActionKind();
	const messageActionStore = useMessageActionStoreApi();
	const isComposerBusy = recordingAudio || !draftLoaded || actionKind === 'edit' || actionKind === 'react';
	const hasFileOrQuote = composerAttachments.length > 0 || actionKind === 'quote';

	useEffect(() => {
		if (isComposerBusy || !unsavedSends.length) {
			return;
		}
		const returningSend = unsavedSends.find(send => send.attachments.length) ?? unsavedSends[0];
		const { attachments, text, quotedMessageIds, alsoSendThreadToChannel } = returningSend;
		let nativeClearTimer: ReturnType<typeof setTimeout> | undefined;

		const returnSend = () => {
			const { getText, getTimeSinceClear, setInput } = composerInputRef.current;
			const nativeClearRemaining = NATIVE_CLEAR_DURATION - getTimeSinceClear();
			if (!attachments.length && nativeClearRemaining > 0) {
				nativeClearTimer = setTimeout(returnSend, nativeClearRemaining);
				return;
			}
			addAttachments(attachments);
			const isComposerEmpty = !getText() && !hasFileOrQuote;
			if (text && (attachments.length || isComposerEmpty)) {
				setInput([getText(), text].filter(Boolean).join('\n'));
				if (alsoSendThreadToChannel) {
					setAlsoSendThreadToChannel(true);
				}
			}
			quotedMessageIds.forEach(messageActionStore.getState().actions.requestQuote);
			setUnsavedSends(sends => sends.filter(send => send !== returningSend));
		};

		returnSend();
		return () => clearTimeout(nativeClearTimer);
	}, [
		isComposerBusy,
		hasFileOrQuote,
		unsavedSends,
		addAttachments,
		setAlsoSendThreadToChannel,
		composerInputRef,
		messageActionStore
	]);

	return (unsavedSend: IUnsavedSend) => setUnsavedSends(sends => [...sends, unsavedSend]);
};
