import { renderHook } from '@testing-library/react-native';
import { makeMutable, useAnimatedReaction } from 'react-native-reanimated';

import { useToolbarHeight } from '../useToolbarHeight';

const EXPANDED_HEIGHT = 56;
const PARTLY_OPEN_ROW_HEIGHT = 20;

const renderToolbarHeight = (pickers: { showEmojiKeyboard: boolean; showEmojiSearchbar: boolean }) => {
	const toolbarHeight = makeMutable(0);
	const rowHeight = makeMutable(PARTLY_OPEN_ROW_HEIGHT);
	const hook = renderHook(() => useToolbarHeight({ toolbarHeight, rowHeight, expandedHeight: EXPANDED_HEIGHT, ...pickers }));
	const [read, react] = jest.mocked(useAnimatedReaction).mock.calls.at(-1)!;
	react(read(), null);
	return { toolbarHeight, ...hook };
};

describe('useToolbarHeight', () => {
	it('publishes the toolbar row height', () => {
		const { toolbarHeight } = renderToolbarHeight({ showEmojiKeyboard: false, showEmojiSearchbar: false });

		expect(toolbarHeight.get()).toBe(PARTLY_OPEN_ROW_HEIGHT);
	});

	it('publishes the full height at once while the emoji picker is open', () => {
		const { toolbarHeight } = renderToolbarHeight({ showEmojiKeyboard: true, showEmojiSearchbar: false });

		expect(toolbarHeight.get()).toBe(EXPANDED_HEIGHT);
	});

	it('publishes no height while the emoji search bar replaces the toolbar', () => {
		const { toolbarHeight } = renderToolbarHeight({ showEmojiKeyboard: true, showEmojiSearchbar: true });

		expect(toolbarHeight.get()).toBe(0);
	});

	it('drops the height when the toolbar leaves the composer, as when audio recording starts', () => {
		const { toolbarHeight, unmount } = renderToolbarHeight({ showEmojiKeyboard: false, showEmojiSearchbar: false });

		unmount();

		expect(toolbarHeight.get()).toBe(0);
	});
});
