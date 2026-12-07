import { renderHook } from '@testing-library/react-native';

import useShortnameToUnicode from './index';
import { setUser } from '~/actions/login';
import { setCustomEmojis } from '~/actions/customEmojis';
import { mockedStore } from '~/reducers/mockedStore';
import { initStore } from '~/lib/store/auxStore';

jest.mock('../useAppSelector', () => ({
	useAppSelector: (selector: (state: ReturnType<typeof mockedStore.getState>) => unknown) => selector(mockedStore.getState())
}));

initStore(mockedStore);

const initialMockedStoreState = () => {
	mockedStore.dispatch(
		setUser({
			settings: {
				preferences: {
					convertAsciiEmoji: true
				}
			}
		})
	);
};

initialMockedStoreState();

const renderShortnameToUnicode = (str: string, isEmojiPicker?: boolean) => {
	const { result } = renderHook(() => useShortnameToUnicode(isEmojiPicker));
	return result.current.formatShortnameToUnicode(str);
};

test('render several emojis', () => {
	const unicodeEmoji = renderShortnameToUnicode(':dog::cat::hamburger::icecream::rocket:');
	expect(unicodeEmoji).toBe('🐶🐱🍔🍦🚀');
});

test('render alias shortnames', () => {
	const unicodeEmoji = renderShortnameToUnicode(':water_wave::thumbs_up::red_heart:');
	expect(unicodeEmoji).toBe('🌊👍\uFE0F❤\uFE0F');
});

test('do NOT resolve a shortcode that collides with a custom emoji name', () => {
	mockedStore.dispatch(setCustomEmojis({ no: { name: 'no', extension: 'png' } }));
	const { result } = renderHook(() => useShortnameToUnicode());
	const unicodeEmoji = result.current.formatShortnameToUnicode(':no:');
	expect(unicodeEmoji).toBe(':no:');
	mockedStore.dispatch(setCustomEmojis({}));
});

test('render unknown emoji', () => {
	const unicodeEmoji = renderShortnameToUnicode(':unknown:');
	expect(unicodeEmoji).toBe(':unknown:');
});

test('render several ascii emojis', () => {
	const unicodeEmoji = renderShortnameToUnicode(":) :( -_- ':-D");
	expect(unicodeEmoji).toBe('🙂 😞 😑 😅');
});

test('do NOT convert ascii when convertAsciiEmoji = false', () => {
	mockedStore.dispatch(
		setUser({
			settings: {
				preferences: {
					convertAsciiEmoji: false
				}
			}
		})
	);
	const unicodeEmoji = renderShortnameToUnicode(':(');
	expect(unicodeEmoji).toBe(':(');
});

test('convert ascii when convertAsciiEmoji = false and isEmojiPicker = true', () => {
	const unicodeEmoji = renderShortnameToUnicode(':(', true);
	expect(unicodeEmoji).toBe('😞');
});
