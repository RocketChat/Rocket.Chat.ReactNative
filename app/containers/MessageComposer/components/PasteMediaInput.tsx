import { type ReactElement } from 'react';

import { PasteInputView } from '~modules/paste-input';
import { usePasteMedia } from '../hooks/usePasteMedia';

export const PasteMediaInput = ({ children }: { children: ReactElement }): ReactElement => (
	<PasteInputView {...usePasteMedia()}>{children}</PasteInputView>
);
