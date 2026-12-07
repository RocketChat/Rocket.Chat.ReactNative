import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useEndpointData } from './useEndpointData';
import sdk from '../services/sdk';

const url = 'chat.getMessage';

const message = {
	_id: '9tYkmJ67wMwmvQouD',
	t: 'uj',
	rid: 'GENERAL',
	ts: '2022-07-05T19:34:30.146Z',
	msg: 'xdani',
	u: {
		_id: 'ombax8oEZnE7N3Mtt',
		username: 'xdani',
		name: 'xdani'
	},
	groupable: false,
	_updatedAt: '2022-07-05T19:34:30.146Z'
};

// mock sdk
jest.mock('../services/sdk', () => ({
	get: jest.fn(() => new Promise(resolve => setTimeout(() => resolve({ success: true, message }), 100)))
}));

describe('useFetch', () => {
	it('should return data after fetch', async () => {
		const { result } = renderHook(() => useEndpointData(url, { msgId: message._id }));
		expect(result.current.loading).toEqual(true);
		expect(result.current.result).toEqual(undefined);
		await waitFor(() => expect(result.current.loading).toEqual(false));
		expect(result.current.loading).toEqual(false);
		expect(result.current.result).toEqual({ success: true, message });
	});

	it('should return error after fetch', async () => {
		const spy = jest
			.spyOn(sdk, 'get')
			.mockImplementation(jest.fn(() => new Promise(resolve => setTimeout(() => resolve({ success: false, error: null }), 100))));

		const { result } = renderHook(() => useEndpointData(url, { msgId: message._id }));
		expect(result.current.loading).toEqual(true);
		expect(result.current.result).toEqual(undefined);
		expect(result.current.error).toEqual(undefined);
		await waitFor(() => expect(result.current.loading).toEqual(false));
		expect(result.current.loading).toEqual(false);
		expect(result.current.result).toEqual(undefined);
		expect(result.current.error).toEqual({ success: false, error: null });

		spy.mockRestore();
	});

	it('refetches only when params change by value', async () => {
		jest
			.mocked(sdk.get)
			.mockReset()
			.mockResolvedValue({ success: true, message } as any);
		const { rerender } = renderHook(({ msgId }: { msgId: string }) => useEndpointData(url, { msgId }), {
			initialProps: { msgId: message._id }
		});
		await waitFor(() => expect(sdk.get).toHaveBeenCalledTimes(1));

		rerender({ msgId: message._id });
		expect(sdk.get).toHaveBeenCalledTimes(1);

		rerender({ msgId: 'another-message' });
		await waitFor(() => expect(sdk.get).toHaveBeenCalledTimes(2));
		expect(sdk.get).toHaveBeenLastCalledWith(url, { msgId: 'another-message' });
	});

	it('refetches when the endpoint changes', async () => {
		jest
			.mocked(sdk.get)
			.mockReset()
			.mockResolvedValue({ success: true, message } as any);
		const { rerender } = renderHook(
			({ endpoint }: { endpoint: typeof url | 'chat.getThreadsList' }) =>
				useEndpointData(endpoint as typeof url, { msgId: message._id }),
			{
				initialProps: { endpoint: url }
			}
		);
		await waitFor(() => expect(sdk.get).toHaveBeenCalledTimes(1));

		rerender({ endpoint: 'chat.getThreadsList' });
		await waitFor(() => expect(sdk.get).toHaveBeenCalledTimes(2));
		expect(sdk.get).toHaveBeenLastCalledWith('chat.getThreadsList', { msgId: message._id });
	});

	it('ignores a response that arrives after a newer request', async () => {
		let resolveFirst: (value: unknown) => void = () => {};
		const latestMessage = { ...message, _id: 'another-message' };
		jest
			.mocked(sdk.get)
			.mockReset()
			.mockImplementationOnce(() => new Promise(resolve => (resolveFirst = resolve)) as any)
			.mockResolvedValueOnce({ success: true, message: latestMessage } as any);
		const { result, rerender } = renderHook(({ msgId }: { msgId: string }) => useEndpointData(url, { msgId }), {
			initialProps: { msgId: message._id }
		});

		rerender({ msgId: latestMessage._id });
		await waitFor(() => expect(result.current.loading).toEqual(false));
		await act(() => resolveFirst({ success: true, message }));

		expect(result.current.loading).toEqual(false);
		expect(result.current.result).toEqual({ success: true, message: latestMessage });
	});
});
