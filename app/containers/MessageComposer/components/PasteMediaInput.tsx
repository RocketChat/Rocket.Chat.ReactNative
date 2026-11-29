import { type ReactElement } from 'react';

import { PasteInputView } from '~modules/paste-input';
import { usePasteMedia } from '../hooks/usePasteMedia';

export const PasteMediaInput = ({ children }: { children: ReactElement }): ReactElement => {
	const onPasteFiles = usePasteMedia();
	return <PasteInputView onPasteFiles={onPasteFiles}>{children}</PasteInputView>;
};
