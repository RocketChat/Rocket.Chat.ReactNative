import { act, renderHook } from '@testing-library/react-native';

import RoomClass from '~/lib/methods/subscriptions/room';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useRoomSubscription } from '../useRoomSubscription';

jest.mock('~/lib/methods/subscriptions/room', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('~/lib/hooks/useAppSelector', () => ({ useAppSelector: jest.fn() }));

const subscribe = jest.fn();
const unsubscribe = jest.fn();

const setAuthenticated = (isAuthenticated: boolean) =>
	jest.mocked(useAppSelector).mockImplementation(selector => selector({ login: { isAuthenticated } } as any));

const renderRoom = (tmid?: string) => renderHook(() => useRoomSubscription('room', tmid));

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(RoomClass).mockImplementation(() => ({ subscribe, unsubscribe }) as any);
});

const settle = () => act(() => new Promise<void>(resolve => setImmediate(resolve)));

it('waits for the login before subscribing, because the server refuses the streams of a signed out connection', async () => {
	setAuthenticated(false);
	const view = renderRoom();
	await settle();
	expect(subscribe).not.toHaveBeenCalled();

	setAuthenticated(true);
	view.rerender({});
	await settle();

	expect(subscribe).toHaveBeenCalledTimes(1);
});

it('keeps the subscription when the socket signs in again', async () => {
	setAuthenticated(true);
	const view = renderRoom();
	await settle();

	setAuthenticated(false);
	view.rerender({});
	setAuthenticated(true);
	view.rerender({});
	await settle();

	expect(subscribe).toHaveBeenCalledTimes(1);
	expect(unsubscribe).not.toHaveBeenCalled();
});

it('never subscribes when the room closes before the login', async () => {
	setAuthenticated(false);
	const view = renderRoom();
	view.unmount();
	await settle();

	expect(subscribe).not.toHaveBeenCalled();
});

it('leaves a thread to the subscription of its room', async () => {
	setAuthenticated(true);
	renderRoom('thread');
	await settle();

	expect(RoomClass).not.toHaveBeenCalled();
});
