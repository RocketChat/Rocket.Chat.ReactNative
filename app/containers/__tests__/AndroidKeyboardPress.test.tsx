import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import RoomTouch from '../Touch';
import MessageTouch from '../message/components/Touchable/Touch';
import { A11yGateContext } from '../message/stores/A11yGate';

jest.mock('react-native-external-keyboard', () => jest.requireActual('react-native-external-keyboard/src/index'));

jest.mock('react-native-external-keyboard/src/utils/useKeyboardPress/useKeyboardPress', () =>
	jest.requireActual('react-native-external-keyboard/src/utils/useKeyboardPress/useKeyboardPress.android')
);

beforeEach(() => {
	jest.useFakeTimers();
});

afterEach(() => {
	jest.useRealTimers();
});

const renderButton = (kind: 'room' | 'message') => {
	const onPress = jest.fn();
	const onLongPress = jest.fn();
	const onBlur = jest.fn();
	const Button = kind === 'room' ? RoomTouch : MessageTouch;
	render(
		<A11yGateContext.Provider value>
			<Button onPress={onPress} onLongPress={onLongPress} onBlur={onBlur}>
				<Text>Open</Text>
			</Button>
		</A11yGateContext.Provider>
	);
	return { button: screen.getByText('Open'), onPress, onLongPress, onBlur };
};

it.each(['room', 'message'] as const)('runs a %s touch immediately even when keyboard focus is active', kind => {
	const { button, onPress } = renderButton(kind);
	fireEvent(button, 'focusChange', { nativeEvent: { isFocused: true } });
	fireEvent(button, 'touchStartCapture');
	if (kind === 'room') fireEvent(button, 'touchEndCapture');
	fireEvent.press(button);
	expect(onPress).toHaveBeenCalledTimes(1);
	jest.runOnlyPendingTimers();
	expect(onPress).toHaveBeenCalledTimes(1);
});

it.each([false, true])('coalesces a keyboard long press with its click, click first = %s', clickFirst => {
	const { button, onPress, onLongPress } = renderButton('message');
	fireEvent(button, 'touchStartCapture');
	fireEvent(button, 'touchCancelCapture');
	if (clickFirst) fireEvent.press(button);
	fireEvent(button, 'keyUpPress', { nativeEvent: { keyCode: 66, isLongPress: true } });
	if (!clickFirst) fireEvent.press(button);
	jest.runOnlyPendingTimers();
	expect(onLongPress).toHaveBeenCalledTimes(1);
	expect(onPress).not.toHaveBeenCalled();
});

it('cancels pending keyboard actions on blur', () => {
	const { button, onPress, onBlur } = renderButton('message');
	fireEvent(button, 'keyUpPress', { nativeEvent: { keyCode: 66, isLongPress: false } });
	fireEvent.press(button);
	fireEvent(button, 'focusChange', { nativeEvent: { isFocused: false } });
	jest.runOnlyPendingTimers();
	expect(onPress).not.toHaveBeenCalled();
	expect(onBlur).toHaveBeenCalledTimes(1);
});

it('accepts a keyboard click after regaining focus', () => {
	const { button, onPress, onLongPress } = renderButton('room');
	fireEvent(button, 'keyUpPress', { nativeEvent: { keyCode: 66, isLongPress: true } });
	fireEvent(button, 'focusChange', { nativeEvent: { isFocused: false } });
	fireEvent(button, 'focusChange', { nativeEvent: { isFocused: true } });
	fireEvent(button, 'keyUpPress', { nativeEvent: { keyCode: 66, isLongPress: false } });
	fireEvent.press(button);
	jest.runOnlyPendingTimers();
	expect(onPress).toHaveBeenCalledTimes(1);
	expect(onLongPress).not.toHaveBeenCalled();
});

it('drops pending keyboard clicks on unmount', () => {
	const { button, onPress } = renderButton('room');
	fireEvent.press(button);
	screen.unmount();
	jest.runOnlyPendingTimers();
	expect(onPress).not.toHaveBeenCalled();
});

it('keeps consecutive taps separate even inside the keyboard debounce interval', () => {
	const { button, onPress } = renderButton('room');
	for (let tap = 0; tap < 2; tap += 1) {
		fireEvent(button, 'touchStartCapture');
		fireEvent(button, 'touchEndCapture');
		fireEvent.press(button);
	}
	expect(onPress).toHaveBeenCalledTimes(2);
	jest.runOnlyPendingTimers();
	expect(onPress).toHaveBeenCalledTimes(2);
});

it('expires a released touch that never produced a click', () => {
	const { button, onPress, onLongPress } = renderButton('room');
	fireEvent(button, 'touchStartCapture');
	fireEvent(button, 'touchEndCapture');
	jest.advanceTimersByTime(100);
	fireEvent.press(button);
	fireEvent(button, 'keyUpPress', { nativeEvent: { keyCode: 66, isLongPress: true } });
	jest.runOnlyPendingTimers();
	expect(onLongPress).toHaveBeenCalledTimes(1);
	expect(onPress).not.toHaveBeenCalled();
});
