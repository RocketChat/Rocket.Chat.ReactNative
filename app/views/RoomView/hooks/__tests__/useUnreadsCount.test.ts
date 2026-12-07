import { act, renderHook } from '@testing-library/react-native';

import database from '~/lib/database';
import { useUnreadsCount } from '../useUnreadsCount';

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: { active: { get: jest.fn() } }
}));

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	__esModule: true,
	isIOS: true
}));

const mockGet = database.active.get as jest.Mock;

type Emit<T> = (value: T) => void;

const setupObservable = () => {
	let emit: Emit<any> | undefined;
	const observeWithColumns = jest.fn(() => ({
		subscribe: (cb: Emit<any>) => {
			emit = cb;
			return { unsubscribe: jest.fn() };
		}
	}));
	mockGet.mockImplementation(() => ({ query: () => ({ observeWithColumns }) }));
	return {
		observeWithColumns,
		emitSubscriptions: (subscriptions: any[]) => act(() => emit?.(subscriptions))
	};
};

describe('useUnreadsCount', () => {
	beforeEach(() => jest.clearAllMocks());

	it('sums the unread count of the observed subscriptions', () => {
		const observable = setupObservable();
		const { result } = renderHook(() => useUnreadsCount('rid-1'));

		expect(result.current).toBeNull();

		observable.emitSubscriptions([{ unread: 3 }, { unread: 2 }]);
		expect(result.current).toBe(5);
	});

	it('excludes subscriptions hiding their unread status', () => {
		const observable = setupObservable();
		const { result } = renderHook(() => useUnreadsCount('rid-1'));

		observable.emitSubscriptions([{ unread: 4 }, { unread: 7, hideUnreadStatus: true }]);
		expect(result.current).toBe(4);
	});

	it('observes every column the count is derived from', () => {
		const observable = setupObservable();
		renderHook(() => useUnreadsCount('rid-1'));

		expect(observable.observeWithColumns).toHaveBeenCalledWith(['unread', 'hide_unread_status']);
	});
});
