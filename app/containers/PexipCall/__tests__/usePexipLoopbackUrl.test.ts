import { act, renderHook } from '@testing-library/react-native';

import { isUntrustedOrigin, markUntrustedOrigin, startPexipLoopbackProxy, stopPexipLoopbackProxy } from '../pexipLoopbackProxy';
import { usePexipLoopbackUrl } from '../usePexipLoopbackUrl';

jest.mock('../pexipLoopbackProxy', () => ({
	...jest.requireActual('../pexipLoopbackProxy'),
	isUntrustedOrigin: jest.fn(() => false),
	markUntrustedOrigin: jest.fn(),
	startPexipLoopbackProxy: jest.fn(),
	stopPexipLoopbackProxy: jest.fn()
}));

const start = jest.mocked(startPexipLoopbackProxy);
const stop = jest.mocked(stopPexipLoopbackProxy);
const mark = jest.mocked(markUntrustedOrigin);
const untrusted = jest.mocked(isUntrustedOrigin);

const deferred = <T>() => {
	let resolve: (value: T) => void = () => {};
	const promise = new Promise<T>(r => (resolve = r));
	return { promise, resolve };
};

type TCall = { callId: string; url: string } | null;

const callA = { callId: 'A', url: 'https://a.example.com/webapp?c=1' };
const callB = { callId: 'B', url: 'https://b.example.com/webapp?c=2' };
const LOOPBACK_A = 'http://127.0.0.1:1/webapp?c=1';

const renderLoopback = (call: TCall) =>
	renderHook(({ call: current }: { call: TCall }) => usePexipLoopbackUrl(current), { initialProps: { call } });

describe('usePexipLoopbackUrl', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		untrusted.mockReturnValue(false);
		start.mockResolvedValue(LOOPBACK_A);
	});

	it('returns no url without a call', () => {
		const { result } = renderLoopback(null);
		act(() => result.current.onTlsError(-1202));
		expect(result.current).toMatchObject({ url: null, loading: false });
		expect(mark).not.toHaveBeenCalled();
		expect(start).not.toHaveBeenCalled();
	});

	it('loads the call url directly for a trusted origin', () => {
		const { result } = renderLoopback(callA);
		expect(result.current).toMatchObject({ url: callA.url, loading: false });
		expect(start).not.toHaveBeenCalled();
	});

	it('ignores errors that are not TLS errors', () => {
		const { result } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1009));
		expect(result.current).toMatchObject({ url: callA.url, loading: false });
		expect(mark).not.toHaveBeenCalled();
		expect(start).not.toHaveBeenCalled();
	});

	it('marks the origin untrusted and serves the loopback url after a TLS error', async () => {
		const { result } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1202));
		expect(mark).toHaveBeenCalledWith(callA.url);
		expect(start).toHaveBeenCalledWith(callA.url);
		expect(result.current.loading).toBe(true);

		await act(async () => {});

		expect(result.current).toMatchObject({ url: LOOPBACK_A, loading: false });
	});

	it('starts the proxy at once for an origin already known to be untrusted', async () => {
		untrusted.mockReturnValue(true);
		const { result } = renderLoopback(callA);
		expect(result.current.loading).toBe(true);
		expect(start).toHaveBeenCalledWith(callA.url);

		await act(async () => {});

		expect(result.current).toMatchObject({ url: LOOPBACK_A, loading: false });
	});

	it('ignores TLS errors once the proxy is serving the call', async () => {
		const { result } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1202));
		await act(async () => {});

		act(() => result.current.onTlsError(-1202));
		await act(async () => {});

		expect(mark).toHaveBeenCalledTimes(1);
		expect(start).toHaveBeenCalledTimes(1);
		expect(result.current.url).toBe(LOOPBACK_A);
	});

	it('falls back to the call url when the proxy cannot start', async () => {
		start.mockResolvedValue(null);
		const { result } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1202));
		await act(async () => {});

		expect(result.current).toMatchObject({ url: callA.url, loading: false });
	});

	it('does not proxy the next call because the previous one was rejected', async () => {
		const { result, rerender } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1202));
		await act(async () => {});

		rerender({ call: callB });

		expect(result.current).toMatchObject({ url: callB.url, loading: false });
		expect(start).toHaveBeenCalledTimes(1);
	});

	it('never renders the next call with the loopback url of the previous one', async () => {
		const urls: (string | null)[] = [];
		const { result, rerender } = renderHook(
			({ call }: { call: TCall }) => {
				const value = usePexipLoopbackUrl(call);
				urls.push(value.url);
				return value;
			},
			{ initialProps: { call: callA as TCall } }
		);
		act(() => result.current.onTlsError(-1202));
		await act(async () => {});
		urls.length = 0;

		rerender({ call: callB });

		expect(urls).not.toContain(LOOPBACK_A);
		expect(result.current.url).toBe(callB.url);
	});

	it('does not serve a slow proxy start of a previous call', async () => {
		const slow = deferred<string | null>();
		start.mockReturnValueOnce(slow.promise);
		const { result, rerender } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1202));

		rerender({ call: callB });
		await act(async () => {
			slow.resolve(LOOPBACK_A);
			await slow.promise;
		});

		expect(result.current).toMatchObject({ url: callB.url, loading: false });
		expect(stop).toHaveBeenCalledTimes(1);
	});

	it('does not serve a slow proxy start of a previous url of the same call', async () => {
		const first = deferred<string | null>();
		const second = deferred<string | null>();
		start.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		const { result, rerender } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1202));

		rerender({ call: { callId: 'A', url: 'https://a.example.com/webapp?c=new' } });
		await act(async () => {
			first.resolve(LOOPBACK_A);
			await first.promise;
		});

		expect(result.current.loading).toBe(true);
		expect(result.current.url).not.toBe(LOOPBACK_A);

		await act(async () => {
			second.resolve('http://127.0.0.1:2/webapp?c=new');
			await second.promise;
		});

		expect(result.current).toMatchObject({ url: 'http://127.0.0.1:2/webapp?c=new', loading: false });
	});

	it('does not serve the proxied url of a previous url of the same call', async () => {
		const second = deferred<string | null>();
		start.mockResolvedValueOnce(LOOPBACK_A).mockReturnValueOnce(second.promise);
		const { result, rerender } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1202));
		await act(async () => {
			await Promise.resolve();
		});
		expect(result.current).toMatchObject({ url: LOOPBACK_A, loading: false });

		rerender({ call: { callId: 'A', url: 'https://a.example.com/webapp?c=new' } });

		expect(result.current.loading).toBe(true);
		expect(result.current.url).not.toBe(LOOPBACK_A);
	});

	it('stops the proxy when the call ends', async () => {
		const { result, rerender } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1202));
		await act(async () => {});

		rerender({ call: null });

		expect(stop).toHaveBeenCalledTimes(1);
		expect(result.current).toMatchObject({ url: null, loading: false });
	});

	it('stops the proxy on unmount', async () => {
		const { result, unmount } = renderLoopback(callA);
		act(() => result.current.onTlsError(-1202));
		await act(async () => {});

		unmount();

		expect(stop).toHaveBeenCalledTimes(1);
	});
});
