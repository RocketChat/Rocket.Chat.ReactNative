import { AppState, View } from 'react-native';
import { Image } from 'expo-image';
import { render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { createStore as createReduxStore } from 'redux';

import RoomView from '../index';
import RoomScreen from '../RoomScreen';
import { createRoomStore, observeRoom } from '../stores/RoomStore';
import { type IRoomViewProps } from '../definitions';
import { type TRoomOrPreview } from '~/definitions/TRoom';
import { isInviteSubscription } from '~/lib/methods/isInviteSubscription';
import { useE2EEStatus } from '../hooks/useE2EEStatus';

const mockSubscriptions = new Map<string, TRoomOrPreview>();
jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: { active: { get: () => ({ _cache: mockSubscriptions }) } }
}));

jest.mock('../RoomScreen', () => {
	const { createElement } = require('react');
	const { View: RNView } = require('react-native');
	return { __esModule: true, default: jest.fn(() => createElement(RNView, { testID: 'room-screen' })) };
});
jest.mock('../components/InvitedRoomScreen', () => {
	const { createElement } = require('react');
	const { View: RNView } = require('react-native');
	return { InvitedRoomScreen: () => createElement(RNView, { testID: 'invited-screen' }) };
});
jest.mock('../components/MissingRoomE2EEKey', () => {
	const { createElement } = require('react');
	const { View: RNView } = require('react-native');
	return { MissingRoomE2EEKey: () => createElement(RNView, { testID: 'missing-key-screen' }) };
});
jest.mock('../components/EncryptedRoom', () => {
	const { createElement } = require('react');
	const { View: RNView } = require('react-native');
	return { EncryptedRoom: () => createElement(RNView, { testID: 'encrypted-screen' }) };
});
jest.mock('../components/RoomViewHeader/RoomViewHeader', () => ({ RoomViewHeader: () => null }));
jest.mock('../hooks/useE2EEStatus', () => ({
	useE2EEStatus: jest.fn(() => ({ showMissingE2EEKey: false, showE2EEDisabledRoom: false, hasE2EEWarning: false }))
}));
jest.mock('~/lib/methods/isInviteSubscription', () => ({ isInviteSubscription: jest.fn(() => false) }));
jest.mock('~/lib/methods/helpers/getUidDirectMessage', () => ({
	getUidDirectMessage: jest.fn()
}));
jest.mock('~/lib/methods/helpers/getRoomTitle', () => ({
	getRoomTitle: jest.fn(() => 'Room Title')
}));

const room: { current: TRoomOrPreview } = { current: { rid: 'rid-1', t: 'c' } };

jest.mock('../stores/RoomStore', () => {
	const { createStore } = require('zustand');
	const store = createStore(() => ({ room: {} }));
	return {
		createRoomStore: jest.fn(() => {
			store.setState({ room: room.current }, true);
			return store;
		}),
		observeRoom: jest.fn((_rid: string, _store: unknown, onReady: () => void) => {
			onReady();
			return jest.fn();
		})
	};
});

const renderRoomView = (params: Record<string, unknown> | null = { rid: 'rid-1', t: 'c' }) => {
	const reduxStore = createReduxStore(() => ({ server: { version: '6.1.0' } }));
	const route = { params: params ?? undefined } as unknown as IRoomViewProps['route'];
	const navigation = { setOptions: jest.fn() } as unknown as IRoomViewProps['navigation'];
	return render(
		<Provider store={reduxStore}>
			<View>
				<RoomView route={route} navigation={navigation} />
			</View>
		</Provider>
	);
};

describe('RoomView', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockSubscriptions.clear();
		room.current = { rid: 'rid-1', t: 'c' };
		jest.mocked(useE2EEStatus).mockReturnValue({ showMissingE2EEKey: false, showE2EEDisabledRoom: false, hasE2EEWarning: false });
		jest.mocked(isInviteSubscription).mockReturnValue(false);
	});

	it('opens a cached subscription ready on the first render and still observes changes', () => {
		const subscription = { id: 'rid-1', rid: 'rid-1', t: 'c', name: 'cached' } as TRoomOrPreview;
		mockSubscriptions.set(subscription.rid, subscription);
		renderRoomView();

		expect(jest.mocked(createRoomStore).mock.calls[0][0].initialRoom).toBe(subscription);
		expect(jest.mocked(RoomScreen).mock.calls[0][0].ready).toBe(true);
		expect(observeRoom).toHaveBeenCalledWith(subscription.rid, expect.anything(), expect.any(Function));
	});

	it('waits for observation when only another room is cached', () => {
		mockSubscriptions.set('other', { rid: 'other', t: 'p' });
		renderRoomView();

		expect(jest.mocked(createRoomStore).mock.calls[0][0].initialRoom).toMatchObject({ rid: 'rid-1', t: 'c' });
		expect(jest.mocked(RoomScreen).mock.calls.map(([props]) => props.ready)).toEqual([false, true]);
	});

	it('mounts the room screen when the room is not blocked', () => {
		renderRoomView();

		expect(screen.getByTestId('room-screen')).toBeOnTheScreen();
	});

	it('renders the empty-room background instead of a room when the route has no identity', () => {
		renderRoomView(null);

		expect(screen.getByTestId('room-view-empty')).toBeOnTheScreen();
		expect(screen.queryByTestId('room-screen')).toBeNull();
	});

	it('renders the empty-room background when the route has a rid but no type', () => {
		renderRoomView({ rid: 'rid-1' });

		expect(screen.getByTestId('room-view-empty')).toBeOnTheScreen();
		expect(screen.queryByTestId('room-screen')).toBeNull();
	});

	it('keeps the room screen unmounted while the room is an invite', () => {
		room.current = { id: 'sub-1', rid: 'rid-1', t: 'c' } as TRoomOrPreview;
		jest.mocked(isInviteSubscription).mockReturnValue(true);

		renderRoomView();

		expect(screen.getByTestId('invited-screen')).toBeOnTheScreen();
		expect(screen.queryByTestId('room-screen')).toBeNull();
	});

	it('keeps the room screen unmounted while the E2EE key is missing', () => {
		room.current = { id: 'sub-1', rid: 'rid-1', t: 'c', encrypted: true } as TRoomOrPreview;
		jest.mocked(useE2EEStatus).mockReturnValue({ showMissingE2EEKey: true, showE2EEDisabledRoom: false, hasE2EEWarning: true });

		renderRoomView();

		expect(screen.getByTestId('missing-key-screen')).toBeOnTheScreen();
		expect(screen.queryByTestId('room-screen')).toBeNull();
	});

	it('keeps the room screen unmounted while the session has E2EE disabled', () => {
		room.current = { id: 'sub-1', rid: 'rid-1', t: 'c', encrypted: true } as TRoomOrPreview;
		jest.mocked(useE2EEStatus).mockReturnValue({ showMissingE2EEKey: false, showE2EEDisabledRoom: true, hasE2EEWarning: true });

		renderRoomView();

		expect(screen.getByTestId('encrypted-screen')).toBeOnTheScreen();
		expect(screen.queryByTestId('room-screen')).toBeNull();
	});

	describe('image memory cache', () => {
		let clearMemoryCache: jest.SpyInstance;

		beforeEach(() => {
			clearMemoryCache = jest.spyOn(Image, 'clearMemoryCache').mockResolvedValue(true);
		});

		afterEach(() => {
			clearMemoryCache.mockRestore();
		});

		it('clears the image memory cache when the room unmounts', () => {
			const { unmount } = renderRoomView();
			expect(clearMemoryCache).not.toHaveBeenCalled();

			unmount();

			expect(clearMemoryCache).toHaveBeenCalledTimes(1);
		});

		it('clears the image memory cache when the app goes to the background', () => {
			const remove = jest.fn();
			let onChange: ((state: string) => void) | undefined;
			const addEventListener = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
				onChange = listener as (state: string) => void;
				return { remove };
			});

			const { unmount } = renderRoomView();
			onChange?.('active');
			expect(clearMemoryCache).not.toHaveBeenCalled();

			onChange?.('background');
			expect(clearMemoryCache).toHaveBeenCalledTimes(1);

			unmount();
			expect(remove).toHaveBeenCalledTimes(1);
			addEventListener.mockRestore();
		});
	});
});
