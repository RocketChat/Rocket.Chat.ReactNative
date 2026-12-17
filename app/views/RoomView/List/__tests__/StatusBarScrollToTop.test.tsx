import { fireEvent, render, screen } from '@testing-library/react-native';
import { ScrollView } from 'react-native';

import { type TListRef } from '~/views/RoomView/definitions';
import { RoomTopInsetContext } from '~/views/RoomView/stores/RoomTopInsetContext';
import { StatusBarScrollToTop } from '../components/StatusBarScrollToTop';

const mockIsFocused = jest.fn(() => true);
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => mockIsFocused() }));

const setup = (topInset = 0) => {
	const getState = jest.fn(() => ({ isAtStart: false, startBuffered: 240 }));
	const scrollToIndex = jest.fn();
	const cancelScroll = jest.fn();
	const onDragStart = jest.fn();
	const listRef = { current: { getState, scrollToIndex, cancelScroll } } as unknown as TListRef;
	render(
		<RoomTopInsetContext.Provider value={topInset}>
			<StatusBarScrollToTop listRef={listRef} onDragStart={onDragStart} />
		</RoomTopInsetContext.Provider>
	);
	const responder = screen.UNSAFE_getByType(ScrollView);
	const moveTo = (y: number) => fireEvent.scroll(responder, { nativeEvent: { contentOffset: { x: 0, y } } });
	return { getState, scrollToIndex, cancelScroll, onDragStart, responder, moveTo };
};

it('jumps across unrendered history but animates a second tap within the rendered range', () => {
	const { getState, scrollToIndex, cancelScroll, onDragStart, responder, moveTo } = setup();
	moveTo(0);
	expect(scrollToIndex).not.toHaveBeenCalled();
	moveTo(12);
	moveTo(11);
	expect(scrollToIndex).toHaveBeenCalledWith({ index: 0, animated: false });
	moveTo(2);
	moveTo(0);
	fireEvent(responder, 'scrollToTop');
	expect(onDragStart).toHaveBeenCalledTimes(1);
	expect(cancelScroll).toHaveBeenCalledTimes(1);
	expect(scrollToIndex).toHaveBeenCalledTimes(1);
	getState.mockReturnValue({ isAtStart: false, startBuffered: 0 });
	moveTo(12);
	moveTo(9);
	expect(scrollToIndex).toHaveBeenLastCalledWith({ index: 0, animated: true });
});

it('leaves a list already at the top in place', () => {
	const { getState, scrollToIndex, moveTo } = setup();
	getState.mockReturnValue({ isAtStart: true, startBuffered: 0 });
	moveTo(12);
	moveTo(0);
	expect(scrollToIndex).not.toHaveBeenCalled();
});

it('keeps the first message below the native header and announcement when jumping to the top', () => {
	const { scrollToIndex, moveTo } = setup(117);
	moveTo(12);
	moveTo(0);
	expect(scrollToIndex).toHaveBeenCalledWith({ index: 0, animated: false, viewOffset: 117 });
});

it('does not claim status bar taps when the room is behind another screen', () => {
	mockIsFocused.mockReturnValueOnce(false);
	expect(setup().responder.props.scrollsToTop).toBe(false);
});
