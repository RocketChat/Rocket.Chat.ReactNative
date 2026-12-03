import { AppsApiError, appsApiFetch, getAppActionButtons, getAppsLanguages } from '../appsApiFetch';
import fetch from '~/lib/methods/helpers/fetch';
import sdk from '~/lib/services/sdk';
import { useAppsStore } from '~/lib/apps/appsStore';
import log from '~/lib/methods/helpers/log';

jest.mock('~/lib/methods/helpers/fetch', () => ({
	__esModule: true,
	default: jest.fn()
}));

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		host: 'https://h',
		currentLogin: { userId: 'u', authToken: 't' }
	}
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

const mockFetch = jest.mocked(fetch);
const mockSdk = sdk as unknown as { host?: string; currentLogin?: { userId: string; authToken: string } };

const response = (status: number, body?: unknown, ok = status >= 200 && status < 300) => ({
	ok,
	status,
	json: jest.fn(() => (body instanceof Error ? Promise.reject(body) : Promise.resolve(body)))
});

describe('appsApiFetch error reporting through the apps store', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockSdk.host = 'https://h';
		mockSdk.currentLogin = { userId: 'u', authToken: 't' };
		useAppsStore.getState().reset();
	});

	describe('real AppsApiError from real appsApiFetch', () => {
		it.each([401, 403, 404])('appsApiFetch rejects %i with an instance of the real AppsApiError', async status => {
			mockFetch.mockResolvedValueOnce(response(status, undefined, false) as never);

			const error = await appsApiFetch('actionButtons').catch(e => e);

			expect(error).toBeInstanceOf(AppsApiError);
			expect(error).toBeInstanceOf(Error);
			expect(error.status).toBe(status);
		});

		it.each([401, 403, 404])('store: real %i from fetchActionButtons is not logged', async status => {
			mockFetch.mockResolvedValueOnce(response(status, undefined, false) as never);

			await expect(useAppsStore.getState().fetchActionButtons()).resolves.toBeUndefined();

			expect(log).not.toHaveBeenCalled();
		});

		it.each([401, 403, 404])('store: real %i from fetchTranslations is not logged', async status => {
			mockFetch.mockResolvedValueOnce(response(status, undefined, false) as never);

			await expect(useAppsStore.getState().fetchTranslations()).resolves.toBeUndefined();

			expect(log).not.toHaveBeenCalled();
		});

		it('store: real 403 keeps previously fetched state', async () => {
			mockFetch.mockResolvedValueOnce(response(200, [{ appId: 'a', actionId: 'b', context: 'c', labelI18n: 'd' }]) as never);
			await useAppsStore.getState().fetchActionButtons();
			const seeded = useAppsStore.getState().actionButtons;
			expect(seeded).toHaveLength(1);

			mockFetch.mockResolvedValueOnce(response(403, undefined, false) as never);
			await useAppsStore.getState().fetchActionButtons();

			expect(useAppsStore.getState().actionButtons).toEqual(seeded);
			expect(log).not.toHaveBeenCalled();
		});

		it('store: real 500 from fetchTranslations is logged once with the real AppsApiError', async () => {
			mockFetch.mockResolvedValueOnce(response(500, undefined, false) as never);

			await useAppsStore.getState().fetchTranslations();

			expect(log).toHaveBeenCalledTimes(1);
			const [logged] = (log as jest.Mock).mock.calls[0];
			expect(logged).toBeInstanceOf(AppsApiError);
			expect(logged.status).toBe(500);
		});

		it('store: real 429 from fetchActionButtons is logged once', async () => {
			mockFetch.mockResolvedValueOnce(response(429, undefined, false) as never);

			await useAppsStore.getState().fetchActionButtons();

			expect(log).toHaveBeenCalledTimes(1);
		});
	});

	describe('failures that are not AppsApiError', () => {
		it('200 whose json() rejects with SyntaxError is logged exactly once with that SyntaxError', async () => {
			const syntax = new SyntaxError('Unexpected token < in JSON');
			mockFetch.mockResolvedValueOnce(response(200, syntax) as never);

			await useAppsStore.getState().fetchActionButtons();

			expect(log).toHaveBeenCalledTimes(1);
			expect(log).toHaveBeenCalledWith(syntax);
		});

		it('200 languages with invalid json is logged once and not treated as unavailable', async () => {
			const syntax = new SyntaxError('bad json');
			mockFetch.mockResolvedValueOnce(response(200, syntax) as never);

			await expect(useAppsStore.getState().fetchTranslations()).resolves.toBeUndefined();

			expect(log).toHaveBeenCalledTimes(1);
			expect(log).toHaveBeenCalledWith(syntax);
		});

		it('missing host: appsApiFetch throws a plain Error, store logs it exactly once', async () => {
			mockSdk.host = undefined;

			const thrown = await appsApiFetch('actionButtons').catch(e => e);
			expect(thrown).toBeInstanceOf(Error);
			expect(thrown).not.toBeInstanceOf(AppsApiError);

			await useAppsStore.getState().fetchActionButtons();

			expect(mockFetch).not.toHaveBeenCalled();
			expect(log).toHaveBeenCalledTimes(1);
			const [logged] = (log as jest.Mock).mock.calls[0];
			expect(logged).toBeInstanceOf(Error);
			expect(logged).not.toBeInstanceOf(AppsApiError);
		});

		it('missing currentLogin: store logs exactly once from fetchTranslations', async () => {
			mockSdk.currentLogin = undefined;

			await useAppsStore.getState().fetchTranslations();

			expect(mockFetch).not.toHaveBeenCalled();
			expect(log).toHaveBeenCalledTimes(1);
		});

		it('network failure (fetch itself rejects with TypeError) is logged exactly once', async () => {
			const network = new TypeError('Network request failed');
			mockFetch.mockRejectedValueOnce(network);

			await useAppsStore.getState().fetchTranslations();

			expect(log).toHaveBeenCalledTimes(1);
			expect(log).toHaveBeenCalledWith(network);
		});

		it('fetch rejecting with a 403-looking plain object is logged exactly once', async () => {
			const value = { status: 403 };
			mockFetch.mockRejectedValueOnce(value);

			await useAppsStore.getState().fetchActionButtons();

			expect(log).toHaveBeenCalledTimes(1);
			expect(log).toHaveBeenCalledWith(value);
		});
	});

	describe('direct service calls', () => {
		it('getAppActionButtons surfaces the 403 AppsApiError to its caller (no swallowing in the service)', async () => {
			mockFetch.mockResolvedValueOnce(response(403, undefined, false) as never);

			await expect(getAppActionButtons()).rejects.toBeInstanceOf(AppsApiError);
		});

		it('getAppsLanguages surfaces a non-ok status with the status preserved', async () => {
			mockFetch.mockResolvedValueOnce(response(404, undefined, false) as never);

			const error = await getAppsLanguages().catch(e => e);

			expect(error).toBeInstanceOf(AppsApiError);
			expect(error.status).toBe(404);
		});

		it('ok:true with status 403 resolves (ok wins), so no AppsApiError and no log', async () => {
			mockFetch.mockResolvedValueOnce(response(403, [], true) as never);

			await expect(useAppsStore.getState().fetchActionButtons()).resolves.toBeUndefined();

			expect(log).not.toHaveBeenCalled();
		});
	});
});
