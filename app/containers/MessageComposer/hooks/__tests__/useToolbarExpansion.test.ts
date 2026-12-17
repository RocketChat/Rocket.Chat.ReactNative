import { renderHook } from '@testing-library/react-native';
import { useKeyboardContext } from 'react-native-keyboard-controller';
import * as Reanimated from 'react-native-reanimated';
import { makeMutable, useAnimatedReaction, useAnimatedStyle } from 'react-native-reanimated';

import { useToolbarExpansion } from '../useToolbarExpansion';
import { useIsScreenReaderEnabled } from '~/lib/hooks/useIsScreenReaderEnabled';
import { isExternalKeyboardConnected } from '~/lib/methods/helpers/externalInput';

let mockIsIOS = true;

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	get isIOS() {
		return mockIsIOS;
	}
}));

jest.mock('~/lib/methods/helpers/externalInput', () => ({
	isExternalKeyboardConnected: jest.fn(() => false)
}));

jest.mock('~/lib/hooks/useIsScreenReaderEnabled', () => ({
	useIsScreenReaderEnabled: jest.fn(() => false)
}));

const renderExpansion = (enabled = true) => {
	const keyboard = renderHook(() => useKeyboardContext()).result.current;
	const keyboardProgress = makeMutable(0);
	jest.mocked(useKeyboardContext).mockReturnValue({ ...keyboard, enabled });
	const { rerender } = renderHook(
		({ focused, picker }: { focused: boolean; picker: boolean }) => useToolbarExpansion(focused, picker, keyboardProgress),
		{
			initialProps: { focused: true, picker: false }
		}
	);
	let previous: unknown = null;
	const frame = (progress: number) => {
		keyboardProgress.set(progress);
		const [read, react] = jest.mocked(useAnimatedReaction).mock.calls.at(-1)!;
		const current = read();
		react(current, previous);
		previous = current;
		const [style] = jest.mocked(useAnimatedStyle).mock.calls.at(-1)!;
		return style();
	};
	return { frame, rerender, keyboardProgress };
};

afterEach(() => {
	jest.restoreAllMocks();
	jest.clearAllMocks();
	mockIsIOS = true;
	jest.mocked(isExternalKeyboardConnected).mockReturnValue(false);
	jest.mocked(useIsScreenReaderEnabled).mockReturnValue(false);
});

test('the toolbar takes no space until keyboard motion and expands in step with it', () => {
	const { frame } = renderExpansion();
	expect(frame(0)).toMatchObject({ height: 0, opacity: 0 });
	expect(frame(0.5)).toMatchObject({ height: 24, opacity: 0.5 });
	expect(frame(1.05)).toMatchObject({ height: 48, opacity: 1, overflow: 'visible' });
});

test('Back keeps the toolbar open until blur and the next focus starts collapsed', () => {
	const { frame, rerender } = renderExpansion();
	frame(1);
	expect(frame(0).height).toBe(48);
	rerender({ focused: false, picker: false });
	expect(frame(0).height).toBe(0);
	rerender({ focused: true, picker: false });
	expect(frame(0).height).toBe(0);
	expect(frame(1).height).toBe(48);
});

test('a cancelled keyboard opening leaves the controls fully usable while focused', () => {
	const { frame } = renderExpansion();
	frame(0.6);
	expect(frame(0).height).toBe(48);
});

test('switching back from Emoji keeps the toolbar expanded without a software keyboard', () => {
	const { frame, rerender } = renderExpansion();
	rerender({ focused: true, picker: true });
	frame(0);
	rerender({ focused: true, picker: false });
	expect(frame(0).height).toBe(48);
});

test('iOS follows software keyboard motion even when a hardware keyboard is connected', () => {
	jest.mocked(isExternalKeyboardConnected).mockReturnValue(true);
	const delay = jest.spyOn(Reanimated, 'withDelay').mockReturnValueOnce(0);
	const cancel = jest.spyOn(Reanimated, 'cancelAnimation');
	const { frame } = renderExpansion();
	expect(frame(0).height).toBe(0);
	expect(delay).toHaveBeenCalledTimes(1);
	expect(frame(0.25).height).toBe(12);
	expect(cancel).toHaveBeenCalledTimes(1);
	expect(frame(0.75).height).toBe(36);
	expect(frame(1).height).toBe(48);
});

test('iOS hardware keyboard focus without software motion expands after the delay and collapses on blur', () => {
	jest.mocked(isExternalKeyboardConnected).mockReturnValue(true);
	const delay = jest.spyOn(Reanimated, 'withDelay');
	const { frame, rerender } = renderExpansion();
	expect(frame(0).height).toBe(48);
	expect(delay).toHaveBeenCalledTimes(1);
	rerender({ focused: false, picker: false });
	expect(frame(0).height).toBe(0);
});

test('iOS motion already underway on focus does not schedule a hardware keyboard fallback', () => {
	jest.mocked(isExternalKeyboardConnected).mockReturnValue(true);
	const delay = jest.spyOn(Reanimated, 'withDelay');
	const { frame } = renderExpansion();
	expect(frame(0.25).height).toBe(12);
	expect(delay).not.toHaveBeenCalled();
});

test('Android hardware keyboard focus expands immediately', () => {
	mockIsIOS = false;
	jest.mocked(isExternalKeyboardConnected).mockReturnValue(true);
	const delay = jest.spyOn(Reanimated, 'withDelay');
	const { frame } = renderExpansion();
	expect(frame(0).height).toBe(48);
	expect(delay).not.toHaveBeenCalled();
});

test('disabled keyboard handling expands immediately', () => {
	const { frame } = renderExpansion(false);
	expect(frame(0).height).toBe(48);
});

test('screen reader users can reach the toolbar immediately', () => {
	jest.mocked(useIsScreenReaderEnabled).mockReturnValue(true);
	const { frame } = renderExpansion();
	expect(frame(0).height).toBe(48);
});

test('layout tracks intermediate progress without waiting for a second animation reaction', () => {
	const { frame, keyboardProgress } = renderExpansion();
	frame(0);
	keyboardProgress.set(0.75);
	const [style] = jest.mocked(useAnimatedStyle).mock.calls.at(-1)!;
	expect(style()).toMatchObject({ height: 36, opacity: 0.75 });
});

test('keyboard movement outside the focused composer leaves the toolbar collapsed', () => {
	const { frame, rerender } = renderExpansion();
	rerender({ focused: false, picker: false });
	expect(frame(1)).toMatchObject({ height: 0, opacity: 0 });
});
