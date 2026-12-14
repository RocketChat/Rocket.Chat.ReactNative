import { act, renderHook } from '@testing-library/react-native';
import * as KeyboardController from 'react-native-keyboard-controller';
import { useAnimatedReaction } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmojiKeyboardProvider, useEmojiKeyboard } from '../useEmojiKeyboard';

let mockIsIOS = false;

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	get isIOS() {
		return mockIsIOS;
	}
}));

const renderKeyboard = () => {
	const handlers = jest.spyOn(KeyboardController, 'useKeyboardHandler');
	jest.mocked(useSafeAreaInsets).mockReturnValue({ bottom: 34, left: 0, right: 0, top: 0 });
	const { result } = renderHook(() => useEmojiKeyboard(), { wrapper: EmojiKeyboardProvider });
	const subscriptions = handlers.mock.calls.map(([handler]) => handler);
	const reactions = jest.mocked(useAnimatedReaction).mock.calls.map(([read, react]) => {
		let previous = read();
		return () => {
			const current = read();
			if (current !== previous) {
				react(current, previous);
				previous = current;
			}
		};
	});
	const frame = (event: keyof (typeof subscriptions)[number], height: number, duration = 250) => {
		for (const handler of subscriptions) {
			handler[event]?.({ height, duration, progress: height / 336, target: 1 });
		}
		reactions.forEach(run => run());
		return result.current.keyboardHeight.get();
	};
	const changePicker = async (action: () => void) => {
		await act(async () => {
			action();
			reactions.forEach(run => run());
		});
		return result.current.keyboardHeight.get();
	};
	return { frame, changePicker, keyboard: result.current };
};

afterEach(() => {
	mockIsIOS = false;
	jest.useRealTimers();
	jest.restoreAllMocks();
	jest.clearAllMocks();
});

test('uses the iOS animation target and follows interactive changes without replaying movement frames', () => {
	mockIsIOS = true;
	const { frame } = renderKeyboard();
	expect(frame('onStart', 336)).toBe(336);
	expect(frame('onMove', 150)).toBe(336);
	expect(frame('onEnd', 336)).toBe(336);
	expect(frame('onStart', 0, 0)).toBe(336);
	expect(frame('onInteractive', 180)).toBe(180);
	expect(frame('onStart', 336)).toBe(336);
	expect(frame('onStart', 0)).toBe(34);
	expect(frame('onMove', 200)).toBe(34);
	expect(frame('onEnd', 0)).toBe(34);
	expect(frame('onStart', 300, 0)).toBe(34);
	expect(frame('onEnd', 300, 0)).toBe(300);
});

test('tracks Android native frames without jumping to the destination or below the safe area', () => {
	const { frame } = renderKeyboard();
	expect(frame('onStart', 336)).toBe(34);
	expect(frame('onMove', 12)).toBe(34);
	expect(frame('onMove', 160)).toBe(160);
	expect(frame('onEnd', 336)).toBe(336);
	expect(frame('onStart', 0)).toBe(336);
	expect(frame('onMove', 210)).toBe(210);
	expect(frame('onMove', 20)).toBe(34);
	expect(frame('onEnd', 0)).toBe(34);
});

test('follows an interrupted interactive dismissal and settles without intermediate frames', () => {
	const { frame } = renderKeyboard();
	expect(frame('onEnd', 336, 0)).toBe(336);
	expect(frame('onInteractive', 170)).toBe(170);
	expect(frame('onStart', 336)).toBe(170);
	expect(frame('onMove', 260)).toBe(260);
	expect(frame('onEnd', 336)).toBe(336);
	expect(frame('onEnd', 0, 0)).toBe(34);
});

test('holds the picker space while opening and leaving emoji search', async () => {
	const { frame, keyboard, changePicker } = renderKeyboard();
	expect(await changePicker(keyboard.openEmojiKeyboard)).toBe(250);
	expect(await changePicker(keyboard.openEmojiSearchbar)).toBe(250);
	expect(frame('onMove', 90)).toBe(250);
	expect(frame('onEnd', 336)).toBe(336);
	await changePicker(keyboard.backToEmojiPicker);
	expect(frame('onMove', 304)).toBe(304);
	expect(frame('onMove', 185)).toBe(250);
	expect(frame('onEnd', 0)).toBe(250);
});

test('keeps the fixed picker space until the Android keyboard reaches it', async () => {
	const { frame, keyboard, changePicker } = renderKeyboard();
	expect(await changePicker(keyboard.openEmojiKeyboard)).toBe(250);
	expect(await changePicker(keyboard.closeEmojiKeyboard)).toBe(250);
	expect(frame('onStart', 336)).toBe(250);
	expect(frame('onMove', 0)).toBe(250);
	expect(frame('onMove', 110)).toBe(250);
	expect(frame('onMove', 275)).toBe(275);
	expect(frame('onEnd', 336)).toBe(336);
});

test('releases a fixed picker immediately on dismissal or cancelled keyboard opening', async () => {
	const { frame, keyboard, changePicker } = renderKeyboard();
	await changePicker(keyboard.openEmojiKeyboard);
	expect(await changePicker(keyboard.resetKeyboard)).toBe(34);
	await changePicker(keyboard.openEmojiKeyboard);
	expect(await changePicker(keyboard.closeEmojiKeyboard)).toBe(250);
	expect(frame('onStart', 336)).toBe(250);
	expect(frame('onEnd', 0)).toBe(34);
});

test('releases the picker space when focus produces no software keyboard events', async () => {
	jest.useFakeTimers();
	const { keyboard, changePicker } = renderKeyboard();
	await changePicker(keyboard.openEmojiKeyboard);
	expect(await changePicker(keyboard.closeEmojiKeyboard)).toBe(250);
	jest.advanceTimersByTime(1000);
	expect(keyboard.keyboardHeight.get()).toBe(34);
});

test('keeps a full-height picker in place while the system keyboard replaces it', async () => {
	const { frame, keyboard, changePicker } = renderKeyboard();
	frame('onEnd', 336);
	await changePicker(keyboard.openEmojiKeyboard);
	expect(frame('onMove', 190)).toBe(336);
	expect(frame('onEnd', 0)).toBe(336);
	await changePicker(keyboard.closeEmojiKeyboard);
	expect(frame('onMove', 120)).toBe(336);
	expect(frame('onEnd', 336)).toBe(336);
});

test('releases the picker space if the system keyboard opening is cancelled', async () => {
	const { frame, keyboard, changePicker } = renderKeyboard();
	frame('onEnd', 336);
	await changePicker(keyboard.openEmojiKeyboard);
	frame('onEnd', 0);
	await changePicker(keyboard.closeEmojiKeyboard);
	expect(frame('onMove', 120)).toBe(336);
	expect(frame('onEnd', 0)).toBe(34);
});

test('shares one native keyboard subscription across composer consumers', () => {
	const subscriptions = jest.spyOn(KeyboardController, 'useKeyboardHandler');
	const { result } = renderHook(() => ({ composer: useEmojiKeyboard(), toolbar: useEmojiKeyboard() }), {
		wrapper: EmojiKeyboardProvider
	});
	expect(subscriptions).toHaveBeenCalledTimes(1);
	expect(result.current.composer.keyboardHeight).toBe(result.current.toolbar.keyboardHeight);
});

test('requires the composer keyboard provider', () => {
	expect(() => renderHook(() => useEmojiKeyboard())).toThrow('useEmojiKeyboard must be used within an EmojiKeyboardProvider');
});
