import { type ReactNode } from 'react';
import { Alert } from 'react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import * as ExpoLocation from 'expo-location';
import { BehaviorSubject } from 'rxjs';

import { useShareLocation } from '../useShareLocation';
import { ComposerProvider } from '../../ComposerStore';
import { createMockedStore } from '~/reducers/mockedStore';
import { updateSettings } from '~/actions/settings';
import { setUser } from '~/actions/login';
import { getSubscriptionByRoomId, observeSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import log from '~/lib/methods/helpers/log';

jest.mock('expo-location', () => ({
	hasServicesEnabledAsync: jest.fn(),
	getForegroundPermissionsAsync: jest.fn(),
	requestForegroundPermissionsAsync: jest.fn(),
	getCurrentPositionAsync: jest.fn(),
	Accuracy: { Balanced: 3, High: 4 }
}));
jest.mock('~/lib/database/services/Subscription', () => {
	const getSubscriptionByRoomId = jest.fn();
	return {
		getSubscriptionByRoomId,
		observeSubscriptionByRoomId: jest.fn((rid: string) =>
			require('rxjs').defer(() => Promise.resolve(getSubscriptionByRoomId(rid)))
		)
	};
});
jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

const mockShowActionSheet = jest.fn();
jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({
		showActionSheet: mockShowActionSheet,
		hideActionSheet: jest.fn()
	})
}));

const location = ExpoLocation as jest.Mocked<typeof ExpoLocation>;
const mockGetSubscription = getSubscriptionByRoomId as jest.Mock;
const mockLog = log as jest.Mock;

const permission = (granted: boolean, canAskAgain: boolean) =>
	({ status: granted ? 'granted' : 'denied', granted, canAskAgain, expires: 'never' }) as any;

const deferred = <T,>() => {
	let resolve: (value: T) => void = () => undefined;
	const promise = new Promise<T>(res => {
		resolve = res;
	});
	return { promise, resolve };
};

const currentRid: { value: string | undefined } = { value: 'rid' };

const setupStore: { current?: ReturnType<typeof createMockedStore> } = {};

const setup = (options: { key?: string } = {}) => {
	const key = 'key' in options ? options.key : 'KEY';
	const store = createMockedStore();
	setupStore.current = store;
	store.dispatch(setUser({ id: 'abc', username: 'rocket.cat', name: 'Rocket Cat' } as any));
	store.dispatch(updateSettings('MapView_Enabled', true));
	store.dispatch(updateSettings('MapView_GMapsAPIKey', key as string));

	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={store}>
			<ComposerProvider roomTitle='Room' rid={currentRid.value as string} t='c'>
				{children}
			</ComposerProvider>
		</Provider>
	);
	return renderHook(() => useShareLocation(), { wrapper });
};

const flush = () =>
	act(async () => {
		await Promise.resolve();
		await Promise.resolve();
	});

describe('useShareLocation room state', () => {
	let alertSpy: jest.SpyInstance;

	beforeEach(() => {
		jest.clearAllMocks();
		currentRid.value = 'rid';
		alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
		location.hasServicesEnabledAsync.mockResolvedValue(true);
		location.getForegroundPermissionsAsync.mockResolvedValue(permission(true, true));
		location.requestForegroundPermissionsAsync.mockResolvedValue(permission(true, true));
	});

	afterEach(() => {
		alertSpy.mockRestore();
	});

	it('does not open the sheet when the room became encrypted after the menu loaded', async () => {
		const subscription = { encrypted: false, federated: false };
		mockGetSubscription.mockResolvedValue(subscription);
		const { result } = setup();
		await waitFor(() => expect(result.current.canShareLocation).toBe(true));

		subscription.encrypted = true;
		await act(async () => {
			await result.current.shareLocation();
		});

		expect(mockShowActionSheet).not.toHaveBeenCalled();
		expect(location.hasServicesEnabledAsync).not.toHaveBeenCalled();
	});

	it('hides the action while the open room is encrypted and shows it again once it is eligible', async () => {
		const room = new BehaviorSubject<{ encrypted: boolean; federated: boolean }>({ encrypted: false, federated: false });
		(observeSubscriptionByRoomId as jest.Mock).mockReturnValueOnce(room);
		const { result } = setup();
		expect(result.current.canShareLocation).toBe(true);

		act(() => room.next({ encrypted: true, federated: false }));
		expect(result.current.canShareLocation).toBe(false);

		act(() => room.next({ encrypted: false, federated: false }));
		expect(result.current.canShareLocation).toBe(true);
	});

	it('gives the sheet a check that follows the room becoming encrypted', async () => {
		const subscription = { encrypted: false, federated: false };
		mockGetSubscription.mockResolvedValue(subscription);
		const { result } = setup();
		await waitFor(() => expect(result.current.canShareLocation).toBe(true));

		await act(async () => {
			await result.current.shareLocation();
		});
		expect(mockShowActionSheet).toHaveBeenCalledTimes(1);
		expect(mockShowActionSheet).toHaveBeenCalledWith(expect.objectContaining({ hasCancel: false }));
		const { canShare } = mockShowActionSheet.mock.calls[0][0].children.props;

		await expect(canShare()).resolves.toBe(true);
		subscription.encrypted = true;
		await expect(canShare()).resolves.toBe(false);
	});

	it.each([
		['hasServicesEnabledAsync', () => location.hasServicesEnabledAsync.mockRejectedValue(new Error('boom'))],
		['getForegroundPermissionsAsync', () => location.getForegroundPermissionsAsync.mockRejectedValue(new Error('boom'))],
		[
			'requestForegroundPermissionsAsync',
			() => {
				location.getForegroundPermissionsAsync.mockResolvedValue(permission(false, true));
				location.requestForegroundPermissionsAsync.mockRejectedValue(new Error('boom'));
			}
		]
	])('an error from %s is logged, shows a message and never opens the sheet', async (_name, arrange) => {
		mockGetSubscription.mockResolvedValue({ encrypted: false, federated: false });
		arrange();
		const { result } = setup();
		await waitFor(() => expect(result.current.canShareLocation).toBe(true));

		await act(async () => {
			await result.current.shareLocation();
		});

		expect(mockShowActionSheet).not.toHaveBeenCalled();
		expect(mockLog).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }));
		expect(alertSpy).toHaveBeenCalledTimes(1);
		expect(alertSpy.mock.calls[0][0]).toBe("Couldn't get your location. Try again.");
	});

	it('services off alerts with the access title and the services message', async () => {
		mockGetSubscription.mockResolvedValue({ encrypted: false, federated: false });
		location.hasServicesEnabledAsync.mockResolvedValue(false);
		const { result } = setup();
		await waitFor(() => expect(result.current.canShareLocation).toBe(true));

		await act(async () => {
			await result.current.shareLocation();
		});

		expect(alertSpy.mock.calls[0].slice(0, 2)).toEqual([
			'Location access needed',
			'Turn on location services to share your location.'
		]);
	});

	it('is off, and does nothing, without a room id', async () => {
		currentRid.value = undefined;
		mockGetSubscription.mockResolvedValue({ encrypted: false, federated: false });
		const { result } = setup();
		await flush();

		expect(mockGetSubscription).not.toHaveBeenCalled();
		expect(result.current.canShareLocation).toBe(false);
		await act(async () => {
			await result.current.shareLocation();
		});
		expect(location.hasServicesEnabledAsync).not.toHaveBeenCalled();
		expect(mockShowActionSheet).not.toHaveBeenCalled();
	});

	it('is off when the key setting was never received', async () => {
		mockGetSubscription.mockResolvedValue({ encrypted: false, federated: false });
		const { result } = setup({ key: undefined });
		await waitFor(() => expect(mockGetSubscription).toHaveBeenCalledWith('rid'));
		await flush();

		expect(result.current.canShareLocation).toBe(false);
	});

	it('hides the action at once when switching to another room, until that room has loaded', async () => {
		const roomB = deferred<{ encrypted: boolean; federated: boolean }>();
		mockGetSubscription.mockImplementation((rid: string) =>
			rid === 'rid' ? Promise.resolve({ encrypted: false, federated: false }) : roomB.promise
		);
		const { result, rerender } = setup();
		await waitFor(() => expect(result.current.canShareLocation).toBe(true));

		currentRid.value = 'room-b';
		rerender({});
		expect(result.current.canShareLocation).toBe(false);

		await act(async () => {
			roomB.resolve({ encrypted: false, federated: false });
		});
		expect(result.current.canShareLocation).toBe(true);
	});

	it('ignores a late answer for the previous room', async () => {
		const roomA = deferred<{ encrypted: boolean; federated: boolean } | null>();
		mockGetSubscription.mockImplementation((rid: string) =>
			rid === 'rid' ? roomA.promise : Promise.resolve({ encrypted: false, federated: false })
		);
		const { result, rerender } = setup();

		currentRid.value = 'room-b';
		rerender({});
		await waitFor(() => expect(result.current.canShareLocation).toBe(true));

		await act(async () => {
			roomA.resolve(null);
		});
		expect(result.current.canShareLocation).toBe(true);
	});

	describe('a tap that outlives its menu', () => {
		const shareable = { encrypted: false, federated: false };

		it('opens no sheet if the composer unmounted while the room check was pending', async () => {
			const check = deferred<typeof shareable>();
			mockGetSubscription.mockResolvedValueOnce(shareable).mockReturnValueOnce(check.promise);
			const { result, unmount } = setup();
			await waitFor(() => expect(result.current.canShareLocation).toBe(true));

			const tap = result.current.shareLocation();
			unmount();
			check.resolve(shareable);
			await tap;

			expect(mockShowActionSheet).not.toHaveBeenCalled();
		});

		it('opens no sheet for the previous room after switching rooms during the check', async () => {
			const check = deferred<typeof shareable>();
			mockGetSubscription.mockResolvedValue(shareable);
			mockGetSubscription.mockResolvedValueOnce(shareable).mockReturnValueOnce(check.promise);
			const { result, rerender } = setup();
			await waitFor(() => expect(result.current.canShareLocation).toBe(true));

			let tap: Promise<void> = Promise.resolve();
			act(() => {
				tap = result.current.shareLocation();
			});
			currentRid.value = 'room-b';
			rerender({});
			await act(async () => {
				check.resolve(shareable);
				await tap;
			});

			expect(mockShowActionSheet).not.toHaveBeenCalled();
		});

		it.each([
			['MapView_Enabled turned off', 'MapView_Enabled', false],
			['the key cleared', 'MapView_GMapsAPIKey', '']
		])('opens no sheet from a menu built before %s', async (_name, setting, value) => {
			mockGetSubscription.mockResolvedValue(shareable);
			const { result } = setup();
			await waitFor(() => expect(result.current.canShareLocation).toBe(true));
			const staleShare = result.current.shareLocation;

			act(() => {
				setupStore.current?.dispatch(updateSettings(setting as any, value as any));
			});
			await act(async () => {
				await staleShare();
			});

			expect(mockShowActionSheet).not.toHaveBeenCalled();
		});

		it('opens one sheet for a double tap', async () => {
			mockGetSubscription.mockResolvedValue(shareable);
			const { result } = setup();
			await waitFor(() => expect(result.current.canShareLocation).toBe(true));

			await act(async () => {
				await Promise.all([result.current.shareLocation(), result.current.shareLocation()]);
			});

			expect(mockShowActionSheet).toHaveBeenCalledTimes(1);
		});

		it('a tap still pending for the previous room does not block a tap in the new room', async () => {
			const check = deferred<typeof shareable>();
			mockGetSubscription.mockResolvedValue(shareable);
			mockGetSubscription.mockResolvedValueOnce(shareable).mockReturnValueOnce(check.promise);
			const { result, rerender } = setup();
			await waitFor(() => expect(result.current.canShareLocation).toBe(true));

			act(() => {
				result.current.shareLocation();
			});
			currentRid.value = 'room-b';
			rerender({});
			await waitFor(() => expect(result.current.canShareLocation).toBe(true));
			await act(async () => {
				await result.current.shareLocation();
			});

			expect(mockShowActionSheet).toHaveBeenCalledTimes(1);
			expect(mockShowActionSheet.mock.calls[0][0].children.props.rid).toBe('room-b');
			await act(async () => {
				check.resolve(shareable);
			});
			expect(mockShowActionSheet).toHaveBeenCalledTimes(1);
		});

		const switchRoomDuringTap = async (arrange: () => void) => {
			mockGetSubscription.mockResolvedValue(shareable);
			arrange();
			const { result, rerender } = setup();
			await waitFor(() => expect(result.current.canShareLocation).toBe(true));

			let tap: Promise<void> = Promise.resolve();
			act(() => {
				tap = result.current.shareLocation();
			});
			await flush();
			currentRid.value = 'room-b';
			rerender({});
			return () => tap;
		};

		it('shows no services alert and asks no permission after switching rooms during the services check', async () => {
			const services = deferred<boolean>();
			const tap = await switchRoomDuringTap(() => location.hasServicesEnabledAsync.mockReturnValueOnce(services.promise));

			await act(async () => {
				services.resolve(false);
				await tap();
			});

			expect(alertSpy).not.toHaveBeenCalled();
			expect(location.getForegroundPermissionsAsync).not.toHaveBeenCalled();
		});

		it('asks no permission after switching rooms while services were being checked as on', async () => {
			const services = deferred<boolean>();
			const tap = await switchRoomDuringTap(() => location.hasServicesEnabledAsync.mockReturnValueOnce(services.promise));

			await act(async () => {
				services.resolve(true);
				await tap();
			});

			expect(location.getForegroundPermissionsAsync).not.toHaveBeenCalled();
			expect(mockShowActionSheet).not.toHaveBeenCalled();
		});

		it('opens no sheet for the previous room when permission is granted after switching rooms', async () => {
			const answer = deferred<ReturnType<typeof permission>>();
			const tap = await switchRoomDuringTap(() => {
				location.getForegroundPermissionsAsync.mockResolvedValueOnce(permission(false, true));
				location.requestForegroundPermissionsAsync.mockReturnValueOnce(answer.promise);
			});

			await act(async () => {
				answer.resolve(permission(true, true));
				await tap();
			});

			expect(mockShowActionSheet).not.toHaveBeenCalled();
		});

		it('logs, but shows no message, when a tap for the previous room fails after switching rooms', async () => {
			let reject: (error: Error) => void = () => undefined;
			const services = new Promise<boolean>((_resolve, rej) => {
				reject = rej;
			});
			const tap = await switchRoomDuringTap(() => location.hasServicesEnabledAsync.mockReturnValueOnce(services));

			await act(async () => {
				reject(new Error('boom'));
				await tap();
			});

			expect(mockLog).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }));
			expect(alertSpy).not.toHaveBeenCalled();
		});

		it('a tap finishing in the previous room does not unlock a pending tap in the new room', async () => {
			const checkA = deferred<typeof shareable>();
			const checkB = deferred<typeof shareable>();
			mockGetSubscription.mockResolvedValue(shareable);
			mockGetSubscription.mockResolvedValueOnce(shareable).mockReturnValueOnce(checkA.promise);
			const { result, rerender } = setup();
			await waitFor(() => expect(result.current.canShareLocation).toBe(true));

			act(() => {
				result.current.shareLocation();
			});
			currentRid.value = 'room-b';
			rerender({});
			await waitFor(() => expect(result.current.canShareLocation).toBe(true));
			mockGetSubscription.mockReturnValueOnce(checkB.promise);
			act(() => {
				result.current.shareLocation();
			});
			await act(async () => {
				checkA.resolve(shareable);
			});
			act(() => {
				result.current.shareLocation();
			});
			await act(async () => {
				checkB.resolve(shareable);
			});
			await flush();

			expect(mockShowActionSheet).toHaveBeenCalledTimes(1);
		});
	});
});
