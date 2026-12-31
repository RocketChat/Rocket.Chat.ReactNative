import { act, renderHook } from '@testing-library/react-native';

import { useAppSelector } from '~/lib/hooks/useAppSelector';
import RoomClass from '~/lib/methods/subscriptions/room';
import sdk from '~/lib/services/sdk';
import { useRoomSubscription } from '../useRoomSubscription';

jest.mock('~/lib/methods/subscriptions/room', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('~/lib/hooks/useAppSelector', () => ({ useAppSelector: jest.fn() }));
jest.mock('~/lib/services/sdk', () => ({ __esModule: true, default: { currentLogin: null } }));

const subscribe = jest.fn();
const unsubscribe = jest.fn();

const setLogin = ({ isAuthenticated, currentLogin }: { isAuthenticated: boolean; currentLogin: object | null }) => {
	(sdk as { currentLogin: object | null }).currentLogin = currentLogin;
	jest.mocked(useAppSelector).mockImplementation(selector => selector({ login: { isAuthenticated } } as any));
};

const settle = () => act(() => new Promise<void>(resolve => setImmediate(resolve)));

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(RoomClass).mockImplementation(() => ({ subscribe, unsubscribe }) as any);
});

it('subscribes a room opened before the login of a newly selected workspace once that login lands', async () => {
	setLogin({ isAuthenticated: true, currentLogin: null });
	const view = renderHook(() => useRoomSubscription('room', undefined));
	await settle();
	expect(subscribe).not.toHaveBeenCalled();

	setLogin({ isAuthenticated: false, currentLogin: null });
	view.rerender({});
	setLogin({ isAuthenticated: true, currentLogin: { userId: 'user' } });
	view.rerender({});
	await settle();
	expect(subscribe).toHaveBeenCalledTimes(1);
});

it('keeps the subscription when the socket signs in again', async () => {
	setLogin({ isAuthenticated: true, currentLogin: { userId: 'user' } });
	const view = renderHook(() => useRoomSubscription('room', undefined));
	await settle();

	setLogin({ isAuthenticated: false, currentLogin: { userId: 'user' } });
	view.rerender({});
	setLogin({ isAuthenticated: true, currentLogin: { userId: 'user' } });
	view.rerender({});
	await settle();

	expect(subscribe).toHaveBeenCalledTimes(1);
	expect(unsubscribe).not.toHaveBeenCalled();
});
