import { act, render } from '@testing-library/react-native';
import { Notifier } from 'react-native-notifier';

import EventEmitter from '~/lib/methods/helpers/events';
import { INAPP_NOTIFICATION_EMITTER } from '~/lib/constants/notifications';
import InAppNotification from '..';

let mockActiveRoute: { name: string } | undefined;

jest.mock('react-native-notifier', () => ({
	Easing: { inOut: jest.fn(() => jest.fn()), quad: jest.fn() },
	Notifier: { showNotification: jest.fn() },
	NotifierRoot: () => null
}));
jest.mock('react-redux', () => ({ useDispatch: () => jest.fn() }));
jest.mock('~/lib/hooks/useAppSelector', () => ({
	useAppSelector: (fn: any) => fn({ room: { subscribedRoom: 'current' }, app: { ready: true, foreground: true } })
}));
jest.mock('~/lib/navigation/appNavigation', () => ({
	__esModule: true,
	default: { navigationRef: { current: { getRootState: () => ({}) } } }
}));
jest.mock('~/lib/methods/helpers/navigation', () => ({ getActiveRoute: () => mockActiveRoute }));

const notify = () =>
	act(() => {
		EventEmitter.emit(INAPP_NOTIFICATION_EMITTER, {
			payload: { rid: 'other-room', _id: 'm1', name: 'bob', message: { msg: 'hi' } }
		} as any);
	});

describe('InAppNotification', () => {
	beforeEach(() => jest.clearAllMocks());

	it.each(['VideoConfWebView', 'JitsiMeetView'])('hides notifications while %s is open', route => {
		mockActiveRoute = { name: route };
		render(<InAppNotification />);
		notify();
		expect(Notifier.showNotification).not.toHaveBeenCalled();
	});

	it('shows notifications on other screens', () => {
		mockActiveRoute = { name: 'RoomView' };
		render(<InAppNotification />);
		notify();
		expect(Notifier.showNotification).toHaveBeenCalledTimes(1);
	});
});
