import { type ReactNode } from 'react';
import { renderHook } from '@testing-library/react-native';
import { createStore } from 'zustand';

import { type TRoomOrPreview } from '~/definitions/TRoom';
import { type RoomStore } from '~/views/RoomView/definitions';
import { RoomScreenContext } from '~/views/RoomView/stores/RoomScreenContext';
import { RoomStoreContext } from '~/views/RoomView/stores/RoomStoreContext';
import { QUERY_SIZE } from '../../constants';
import { useIsFirstPagePending } from '../useIsFirstPagePending';

const subscription = (lastOpen: Date | null) => ({ id: 'sub-1', rid: 'rid-1', t: 'c', lastOpen }) as unknown as TRoomOrPreview;
const routePreview = { rid: 'rid-1', t: 'c' } as TRoomOrPreview;

const renderGate = ({
	room,
	ready,
	loading,
	localWindowSize
}: {
	room: TRoomOrPreview;
	ready: boolean;
	loading: boolean;
	localWindowSize: number;
}) => {
	const store = createStore(() => ({ room })) as unknown as RoomStore;
	const wrapper = ({ children }: { children: ReactNode }) => (
		<RoomStoreContext.Provider value={store}>
			<RoomScreenContext.Provider value={{ ready, loading, lastSeen: null, clearLastSeen: jest.fn() }}>
				{children}
			</RoomScreenContext.Provider>
		</RoomStoreContext.Provider>
	);
	return renderHook(() => useIsFirstPagePending(localWindowSize), { wrapper }).result.current;
};

describe('useIsFirstPagePending', () => {
	it('is pending while a room that never loaded a page is loading', () => {
		expect(renderGate({ room: subscription(null), ready: true, loading: true, localWindowSize: 1 })).toBe(true);
	});

	it('is not pending once the first page was stored', () => {
		expect(renderGate({ room: subscription(new Date()), ready: true, loading: true, localWindowSize: 1 })).toBe(false);
	});

	it('is not pending when the load settled without storing a page', () => {
		expect(renderGate({ room: subscription(null), ready: true, loading: false, localWindowSize: 1 })).toBe(false);
	});

	it('is not pending for a room the user has not joined', () => {
		expect(renderGate({ room: routePreview, ready: true, loading: true, localWindowSize: 0 })).toBe(false);
	});

	it('is pending before the room record is known when less than a page is stored', () => {
		expect(renderGate({ room: routePreview, ready: false, loading: false, localWindowSize: QUERY_SIZE - 1 })).toBe(true);
	});

	it('is not pending before the room record is known when a full page is stored', () => {
		expect(renderGate({ room: routePreview, ready: false, loading: false, localWindowSize: QUERY_SIZE })).toBe(false);
	});
});
