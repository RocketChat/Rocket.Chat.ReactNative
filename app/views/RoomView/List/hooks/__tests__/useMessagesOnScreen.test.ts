import { act, renderHook } from '@testing-library/react-native';

import { type TAnyMessageModel } from '~/definitions/IMessage';
import { isMessageOnScreen } from '~/lib/methods/messagesOnScreen';
import { useMessagesOnScreen } from '../useMessagesOnScreen';

type TMessagesOnScreenPair = ReturnType<typeof useMessagesOnScreen>;
type TViewToken = Parameters<NonNullable<TMessagesOnScreenPair['onViewableItemsChanged']>>[0]['viewableItems'][number];

const viewToken = (id: string, isViewable = true) =>
	({
		item: { id } as TAnyMessageModel,
		key: id,
		index: 0,
		isViewable
	}) as TViewToken;

const reportViewableMessages = (pair: TMessagesOnScreenPair, viewableItems: TViewToken[]) =>
	act(() => pair.onViewableItemsChanged?.({ viewableItems, changed: [], start: 0, end: 0, startBuffered: 0, endBuffered: 0 }));

describe('useMessagesOnScreen', () => {
	it('reports the messages the list shows as on screen, and only those', () => {
		const { result } = renderHook(() => useMessagesOnScreen());

		reportViewableMessages(result.current, [viewToken('shown'), viewToken('leaving', false)]);

		expect(isMessageOnScreen('shown')).toBe(true);
		expect(isMessageOnScreen('leaving')).toBe(false);
		expect(isMessageOnScreen('never-rendered')).toBe(false);
	});

	it('forgets messages that scrolled off screen', () => {
		const { result } = renderHook(() => useMessagesOnScreen());

		reportViewableMessages(result.current, [viewToken('first')]);
		reportViewableMessages(result.current, [viewToken('second')]);

		expect(isMessageOnScreen('first')).toBe(false);
		expect(isMessageOnScreen('second')).toBe(true);
	});

	it('keeps the messages of a list underneath while another list is open', () => {
		const roomList = renderHook(() => useMessagesOnScreen());
		const threadList = renderHook(() => useMessagesOnScreen());

		reportViewableMessages(roomList.result.current, [viewToken('in-room')]);
		reportViewableMessages(threadList.result.current, [viewToken('in-thread')]);

		expect(isMessageOnScreen('in-room')).toBe(true);
		expect(isMessageOnScreen('in-thread')).toBe(true);

		threadList.unmount();

		expect(isMessageOnScreen('in-room')).toBe(true);
		expect(isMessageOnScreen('in-thread')).toBe(false);
		roomList.unmount();
	});

	it('reports nothing on screen once the list unmounts', () => {
		const { result, unmount } = renderHook(() => useMessagesOnScreen());
		reportViewableMessages(result.current, [viewToken('shown')]);

		unmount();

		expect(isMessageOnScreen('shown')).toBe(false);
	});
});
