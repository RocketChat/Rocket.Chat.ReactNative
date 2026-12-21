import { useEffect } from 'react';
import { type SharedValue, useAnimatedReaction } from 'react-native-reanimated';

interface IToolbarHeightInput {
	toolbarHeight: SharedValue<number>;
	rowHeight: SharedValue<number>;
	expandedHeight: number;
	showEmojiKeyboard: boolean;
	showEmojiSearchbar: boolean;
}

export const useToolbarHeight = ({
	toolbarHeight,
	rowHeight,
	expandedHeight,
	showEmojiKeyboard,
	showEmojiSearchbar
}: IToolbarHeightInput) => {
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

	useEffect(() => () => toolbarHeight.set(0), [toolbarHeight]);
};
