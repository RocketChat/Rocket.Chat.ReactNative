import log from '..';

let mockNativeScenario: 'cancelBeforeStart' | 'cancelBeforeHeaders' | 'cancelWhileReadingBody' | 'offline';
const mockRecordError = jest.fn();
const mockNotify = jest.fn();

jest.mock('@bugsnag/react-native', () => ({
	__esModule: true,
	default: { start: jest.fn(), leaveBreadcrumb: jest.fn(), notify: (error: Error) => mockNotify(error) }
}));

jest.mock('@react-native-firebase/crashlytics', () => ({
	getCrashlytics: () => ({ recordError: mockRecordError })
}));

jest.mock('expo/build/winter/fetch/ExpoFetchModule', () => {
	const canceled = () => Object.assign(new Error('Fetch request has been canceled'), { code: 'ERR_FETCH_REQUEST_CANCELED' });
	class NativeResponse {
		rejectPending?: (error: Error) => void;
		addListener() {}
		removeAllListeners() {}
		text() {
			return new Promise((_, reject) => {
				this.rejectPending = reject;
			});
		}
	}
	class NativeRequest {
		response: NativeResponse;
		constructor(response: NativeResponse) {
			this.response = response;
		}
		start() {
			if (mockNativeScenario === 'offline') {
				return Promise.reject(new Error('The Internet connection appears to be offline.'));
			}
			if (mockNativeScenario === 'cancelWhileReadingBody') {
				return Promise.resolve();
			}
			return new Promise((_, reject) => {
				this.response.rejectPending = reject;
			});
		}
		cancel() {
			this.response.rejectPending?.(canceled());
		}
	}
	return { ExpoFetchModule: { NativeRequest, NativeResponse } };
});

let expoFetch: (url: string, init: { signal: AbortSignal }) => Promise<{ text: () => Promise<string> }>;
jest.isolateModules(() => {
	expoFetch = jest.requireActual('expo/build/winter/fetch/fetch').fetch;
});

const flush = () => new Promise(resolve => setImmediate(resolve));

const requestError = async (scenario: typeof mockNativeScenario): Promise<Error> => {
	mockNativeScenario = scenario;
	const controller = new AbortController();
	if (scenario === 'cancelBeforeStart') {
		controller.abort();
	}
	const pending = expoFetch('https://open.rocket.chat/api/v1/me', { signal: controller.signal })
		.then(response => response.text())
		.catch((error: Error) => error);
	await flush();
	if (scenario !== 'offline') {
		controller.abort();
	}
	return (await pending) as Error;
};

const reportsFor = (error: unknown) => {
	log(error);
	return { bugsnag: mockNotify.mock.calls.length, crashlytics: mockRecordError.mock.calls.length };
};

const NOT_REPORTED = { bugsnag: 0, crashlytics: 0 };
const REPORTED = { bugsnag: 1, crashlytics: 1 };

describe('log', () => {
	const globalWithDev = global as unknown as { __DEV__: boolean };

	beforeEach(() => {
		jest.clearAllMocks();
		jest.spyOn(console, 'error').mockImplementation(() => {});
		globalWithDev.__DEV__ = false;
	});

	afterEach(() => {
		globalWithDev.__DEV__ = true;
		jest.restoreAllMocks();
	});

	it('does not report a request cancelled before it starts', async () => {
		const error = await requestError('cancelBeforeStart');

		expect(error.message).toBe('fetch failed: The operation was aborted.');
		expect(reportsFor(error)).toEqual(NOT_REPORTED);
	});

	it('does not report a request cancelled before the response headers', async () => {
		const error = await requestError('cancelBeforeHeaders');

		expect(error.message).toBe('fetch failed: Fetch request has been canceled');
		expect(reportsFor(error)).toEqual(NOT_REPORTED);
	});

	it('does not report a request cancelled while reading the body', async () => {
		const error = await requestError('cancelWhileReadingBody');

		expect(error).toMatchObject({ message: 'Fetch request has been canceled', code: 'ERR_FETCH_REQUEST_CANCELED' });
		expect(reportsFor(error)).toEqual(NOT_REPORTED);
	});

	it('does not report an AbortError', () => {
		const error = Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });

		expect(reportsFor(error)).toEqual(NOT_REPORTED);
	});

	it('reports a request that failed because the device is offline', async () => {
		const error = await requestError('offline');

		expect(error.message).toBe('fetch failed: The Internet connection appears to be offline.');
		expect(reportsFor(error)).toEqual(REPORTED);
	});

	it.each([
		['a TLS failure', 'fetch failed: An SSL error has occurred and a secure connection to the server cannot be made.'],
		['a plain error', 'Something broke']
	])('reports %s', (_, message) => {
		expect(reportsFor(new Error(message))).toEqual(REPORTED);
	});
});
