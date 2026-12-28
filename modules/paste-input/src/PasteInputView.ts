import { requireNativeView } from 'expo';

import { type IPasteInputViewProps } from './PasteInput.types';

export const PasteInputView = requireNativeView<IPasteInputViewProps>('PasteInput');
