import { type ReactElement } from 'react';

import { useFocused, useShowMarkdownToolbar } from '~/containers/MessageComposer/context';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import { Markdown } from './Markdown';
import { Default } from './Default';
import { EmojiKeyboard } from './EmojiKeyboard';
import { Container } from './Container';
import { MicOrSendButton } from '../Buttons/MicOrSendButton';
import { EmptySpace } from './EmptySpace';
import { CancelEdit } from '../CancelEdit';
import { useToolbarExpansion } from '~/containers/MessageComposer/hooks/useToolbarExpansion';
import { useEmojiKeyboard } from '~/containers/MessageComposer/hooks/useEmojiKeyboard';

export const Toolbar = (): ReactElement | null => {
	const focused = useFocused();
	const { showEmojiKeyboard, showEmojiSearchbar, keyboardProgress } = useEmojiKeyboard();
	const showMarkdownToolbar = useShowMarkdownToolbar();
	const expansion = useToolbarExpansion(focused, showEmojiKeyboard || showEmojiSearchbar, keyboardProgress);

	if (showEmojiSearchbar) {
		return null;
	}

	if (showEmojiKeyboard) {
		return <EmojiKeyboard />;
	}

	if (isAndroid && !focused) {
		return null;
	}

	return (
		<Container expansion={expansion} hidden={!focused}>
			{showMarkdownToolbar ? <Markdown /> : <Default />}
			<EmptySpace />
			<CancelEdit />
			<MicOrSendButton />
		</Container>
	);
};
