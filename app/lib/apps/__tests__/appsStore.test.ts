import { onAppsStreamData, useAppsStore } from '../appsStore';
import { UIActionButtonContext } from '../definitions';
import { AppsApiError } from '~/lib/services/appsApiFetch';
import log from '~/lib/methods/helpers/log';

const mockGetAppActionButtons = jest.fn(() =>
	Promise.resolve([
		{ appId: 'app-id', actionId: 'summarize', context: UIActionButtonContext.MESSAGE_BOX_ACTION, labelI18n: 'summarize' }
	])
);
const mockGetAppsLanguages = jest.fn(() =>
	Promise.resolve({ apps: [{ id: 'app-id', languages: { en: { summarize: 'Summarize' }, pt_BR: { summarize: 'Resumir' } } }] })
);
jest.mock('~/lib/services/appsApiFetch', () => ({
	AppsApiError: class extends Error {
		status: number;

		constructor(message: string, status: number) {
			super(message);
			this.status = status;
		}
	},
	getAppActionButtons: () => mockGetAppActionButtons(),
	getAppsLanguages: () => mockGetAppsLanguages()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

let mockServerVersion: string | null = '8.9.0';
jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: () => ({ server: { version: mockServerVersion } }) }
}));

const flush = () => new Promise(resolve => setImmediate(resolve));

describe('appsStore', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockServerVersion = '8.9.0';
		useAppsStore.getState().reset();
	});

	it('stores the fetched action buttons and translations', async () => {
		await useAppsStore.getState().fetchActionButtons();
		await useAppsStore.getState().fetchTranslations();

		expect(useAppsStore.getState().actionButtons).toHaveLength(1);
		expect(useAppsStore.getState().translations).toEqual({
			'app-id': { en: { summarize: 'Summarize' }, 'pt-br': { summarize: 'Resumir' } }
		});
	});

	it('drops responses that resolve after reset', async () => {
		const pendingButtons = useAppsStore.getState().fetchActionButtons();
		const pendingTranslations = useAppsStore.getState().fetchTranslations();
		useAppsStore.getState().reset();
		await Promise.all([pendingButtons, pendingTranslations]);

		expect(useAppsStore.getState().actionButtons).toEqual([]);
		expect(useAppsStore.getState().translations).toEqual({});
	});

	it('does not log when the server has no Apps-Engine', async () => {
		mockGetAppActionButtons.mockRejectedValueOnce(new AppsApiError('Not found', 404));

		await useAppsStore.getState().fetchActionButtons();

		expect(log).not.toHaveBeenCalled();
	});

	it.each([401, 403, 500, 502])('logs a %i from a server that has the route', async status => {
		const error = new AppsApiError('Rejected', status);
		mockGetAppActionButtons.mockRejectedValueOnce(error);

		await useAppsStore.getState().fetchActionButtons();

		expect(log).toHaveBeenCalledTimes(1);
		expect(log).toHaveBeenCalledWith(error);
	});

	it('refetches only the action buttons on actions/changed', async () => {
		onAppsStreamData({ fields: { args: [['actions/changed', []]] } });
		await flush();

		expect(mockGetAppActionButtons).toHaveBeenCalledTimes(1);
		expect(mockGetAppsLanguages).not.toHaveBeenCalled();
	});

	it.each(['app/added', 'app/updated', 'app/removed'])('refetches the action buttons and translations on %s', async event => {
		onAppsStreamData({ fields: { args: [[event, ['app-id']]] } });
		await flush();

		expect(mockGetAppsLanguages).toHaveBeenCalledTimes(1);
		expect(mockGetAppActionButtons).toHaveBeenCalledTimes(1);
	});

	it.each(['3.11.6', '4.2.4'])('does not request the action buttons from a %s server, which has no such route', async version => {
		mockServerVersion = version;

		await useAppsStore.getState().fetchActionButtons();
		onAppsStreamData({ fields: { args: [['app/added', ['app-id']]] } });
		await flush();

		expect(mockGetAppActionButtons).not.toHaveBeenCalled();
		expect(useAppsStore.getState().actionButtons).toEqual([]);
		expect(log).not.toHaveBeenCalled();
	});

	it.each(['4.3.0', '9.0.0'])('requests the action buttons from a %s server', async version => {
		mockServerVersion = version;

		await useAppsStore.getState().fetchActionButtons();

		expect(mockGetAppActionButtons).toHaveBeenCalledTimes(1);
		expect(useAppsStore.getState().actionButtons).toHaveLength(1);
	});

	it('retries a skipped fetch once the server version supports the route', async () => {
		mockServerVersion = '4.2.4';
		await useAppsStore.getState().fetchActionButtons();

		mockServerVersion = '4.3.0';
		await useAppsStore.getState().retrySkippedActionButtons();
		expect(useAppsStore.getState().actionButtons).toHaveLength(1);
		await useAppsStore.getState().retrySkippedActionButtons();

		expect(mockGetAppActionButtons).toHaveBeenCalledTimes(1);
	});

	it('drops a skipped fetch on reset', async () => {
		mockServerVersion = '4.2.4';
		await useAppsStore.getState().fetchActionButtons();
		useAppsStore.getState().reset();

		mockServerVersion = '4.3.0';
		await useAppsStore.getState().retrySkippedActionButtons();

		expect(mockGetAppActionButtons).not.toHaveBeenCalled();
	});
});
