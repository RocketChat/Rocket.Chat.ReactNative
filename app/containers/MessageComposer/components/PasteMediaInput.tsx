import { type ReactElement } from 'react';

import { PasteInputView } from '~modules/paste-input';
import { useMessageActionKind } from '~/containers/message/stores/MessageActionStore';
import { usePasteMedia } from '../hooks/usePasteMedia';

export const PasteMediaInput = ({ children }: { children: ReactElement }): ReactElement => {
	const onPasteFiles = usePasteMedia();
	const isEditingMessage = useMessageActionKind() === 'edit';
	return (
		<PasteInputView enabled={!isEditingMessage} onPasteFiles={onPasteFiles}>
			{children}
		</PasteInputView>
	);
};
