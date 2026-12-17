import { type ReactElement } from 'react';
import { useAnimatedReaction } from 'react-native-reanimated';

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
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { toolbarRowHeight } from '~/containers/MessageComposer/constants';

export const Toolbar = (): ReactElement | null => {
	const focused = useFocused();
	const { showEmojiKeyboard, showEmojiSearchbar, keyboardProgress, toolbarHeight } = useEmojiKeyboard();
	const showMarkdownToolbar = useShowMarkdownToolbar();
	const { fontScaleLimited } = useResponsiveLayout();
	const { style: expansionStyle, rowHeight } = useToolbarExpansion(
		focused,
		showEmojiKeyboard || showEmojiSearchbar,
		keyboardProgress
	);
	const expandedHeight = toolbarRowHeight(fontScaleLimited);

	useAnimatedReaction(
		() => {
			if (showEmojiSearchbar) {
				return 0;
			}
			return showEmojiKeyboard ? expandedHeight : rowHeight.get();
		},
		height => toolbarHeight.set(height),
		[showEmojiSearchbar, showEmojiKeyboard, expandedHeight]
	);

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
		<Container expansion={expansionStyle} hidden={!focused}>
			{showMarkdownToolbar ? <Markdown /> : <Default />}
			<EmptySpace />
			<CancelEdit />
			<MicOrSendButton />
		</Container>
	);
};
