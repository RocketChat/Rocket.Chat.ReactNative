import { act, renderHook } from '@testing-library/react-native';

import { DRAW_DISTANCE, FIRST_PAINT_DRAW_DISTANCE } from '~/views/RoomView/List/constants';
import { useDrawDistance } from '../useDrawDistance';

let mockIsIOS = true;
const mockNavigation = { addListener: jest.fn() };

jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation }));
jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	get isIOS() {
		return mockIsIOS;
	}
}));

const renderDrawDistance = () => {
	const onScrollBeginDrag = jest.fn();
	const unsubscribe = jest.fn();
	mockNavigation.addListener.mockReturnValue(unsubscribe);
	const hook = renderHook(() => useDrawDistance(onScrollBeginDrag));
	const finishTransition = (closing = false) => {
		const listener = mockNavigation.addListener.mock.calls.find(([event]) => event === 'transitionEnd')?.[1];
		act(() => listener({ data: { closing } }));
	};
	return { ...hook, finishTransition, onScrollBeginDrag, unsubscribe };
};

beforeEach(() => {
	jest.useFakeTimers();
	mockIsIOS = true;
	mockNavigation.addListener.mockClear();
});

afterEach(() => {
	jest.useRealTimers();
});

it('keeps offscreen work out of the opening transition even after the list has loaded', () => {
	const { result, finishTransition, unsubscribe } = renderDrawDistance();
	act(result.current.widenAfterFirstPaint);
	finishTransition(true);
	expect(result.current.drawDistance).toBe(FIRST_PAINT_DRAW_DISTANCE);

	finishTransition();
	expect(result.current.drawDistance).toBe(DRAW_DISTANCE);
	expect(unsubscribe).toHaveBeenCalledTimes(1);
});

it('keeps the first paint narrow if the transition ends before the list loads', () => {
	const { result, finishTransition } = renderDrawDistance();
	finishTransition();
	expect(result.current.drawDistance).toBe(FIRST_PAINT_DRAW_DISTANCE);

	act(result.current.widenAfterFirstPaint);
	expect(result.current.drawDistance).toBe(DRAW_DISTANCE);
});

it('expands immediately when the user starts scrolling and still signals the resize handler', () => {
	const { result, onScrollBeginDrag } = renderDrawDistance();
	act(result.current.widenAfterFirstPaint);
	act(result.current.beginDrag);
	expect(onScrollBeginDrag).toHaveBeenCalledTimes(1);
	expect(result.current.drawDistance).toBe(DRAW_DISTANCE);
});

it('expands even when there is no transition event', () => {
	const { result } = renderDrawDistance();
	act(result.current.widenAfterFirstPaint);
	act(() => {
		jest.runOnlyPendingTimers();
	});
	expect(result.current.drawDistance).toBe(DRAW_DISTANCE);
});

it('waits for the first drag on Android and forwards every drag to the resize handler', () => {
	mockIsIOS = false;
	const { result, onScrollBeginDrag } = renderDrawDistance();
	act(result.current.widenAfterFirstPaint);
	act(() => {
		jest.runOnlyPendingTimers();
	});
	expect(result.current.drawDistance).toBe(FIRST_PAINT_DRAW_DISTANCE);
	expect(mockNavigation.addListener).not.toHaveBeenCalled();

	act(result.current.beginDrag);
	expect(result.current.drawDistance).toBe(DRAW_DISTANCE);
	expect(onScrollBeginDrag).toHaveBeenCalledTimes(1);

	act(result.current.beginDrag);
	expect(onScrollBeginDrag).toHaveBeenCalledTimes(2);
});
