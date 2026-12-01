import { useAppsStore } from '../appsStore';
import { AppsApiError } from '~/lib/services/appsApiFetch';
import log from '~/lib/methods/helpers/log';

const mockGetAppActionButtons = jest.fn(() =>
	Promise.resolve([{ appId: 'app-id', actionId: 'summarize', context: 'messageBoxAction', labelI18n: 'summarize' }])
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

const SILENCED_STATUSES = [401, 403, 404];
const ALL_STATUSES = Array.from({ length: 500 }, (_, i) => i + 100);

describe('appsStore error reporting', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		useAppsStore.getState().reset();
	});

	it('AC1: does not log a 403 from fetchActionButtons and keeps actionButtons unchanged', async () => {
		await useAppsStore.getState().fetchActionButtons();
		const seeded = useAppsStore.getState().actionButtons;
		expect(seeded).toHaveLength(1);

		mockGetAppActionButtons.mockRejectedValueOnce(new AppsApiError('Forbidden', 403));
		await useAppsStore.getState().fetchActionButtons();

		expect(log).not.toHaveBeenCalled();
		expect(useAppsStore.getState().actionButtons).toEqual(seeded);
	});

	it('AC2: does not log a 401 from fetchActionButtons and keeps actionButtons unchanged', async () => {
		await useAppsStore.getState().fetchActionButtons();
		const seeded = useAppsStore.getState().actionButtons;

		mockGetAppActionButtons.mockRejectedValueOnce(new AppsApiError('Unauthorized', 401));
		await useAppsStore.getState().fetchActionButtons();

		expect(log).not.toHaveBeenCalled();
		expect(useAppsStore.getState().actionButtons).toEqual(seeded);
	});

	it('AC2: does not log a 404 from fetchActionButtons and keeps actionButtons unchanged', async () => {
		await useAppsStore.getState().fetchActionButtons();
		const seeded = useAppsStore.getState().actionButtons;

		mockGetAppActionButtons.mockRejectedValueOnce(new AppsApiError('Not found', 404));
		await useAppsStore.getState().fetchActionButtons();

		expect(log).not.toHaveBeenCalled();
		expect(useAppsStore.getState().actionButtons).toEqual(seeded);
	});

	it.each(SILENCED_STATUSES)('AC3: does not log a %i from fetchTranslations', async status => {
		mockGetAppsLanguages.mockRejectedValueOnce(new AppsApiError('Rejected', status));

		await useAppsStore.getState().fetchTranslations();

		expect(log).not.toHaveBeenCalled();
	});

	it('AC4: logs a plain Error from fetchActionButtons exactly once with that error', async () => {
		const error = new Error('Network request failed');
		mockGetAppActionButtons.mockRejectedValueOnce(error);

		await useAppsStore.getState().fetchActionButtons();

		expect(log).toHaveBeenCalledTimes(1);
		expect(log).toHaveBeenCalledWith(error);
	});

	it('AC4: logs a plain Error from fetchTranslations exactly once with that error', async () => {
		const error = new Error('Network request failed');
		mockGetAppsLanguages.mockRejectedValueOnce(error);

		await useAppsStore.getState().fetchTranslations();

		expect(log).toHaveBeenCalledTimes(1);
		expect(log).toHaveBeenCalledWith(error);
	});

	it('AC4: logs a 500 AppsApiError from fetchTranslations exactly once with that error', async () => {
		const error = new AppsApiError('Server error', 500);
		mockGetAppsLanguages.mockRejectedValueOnce(error);

		await useAppsStore.getState().fetchTranslations();

		expect(log).toHaveBeenCalledTimes(1);
		expect(log).toHaveBeenCalledWith(error);
	});

	it('AC4: logs a non-Error rejection from fetchActionButtons exactly once with that value', async () => {
		mockGetAppActionButtons.mockRejectedValueOnce('boom');

		await useAppsStore.getState().fetchActionButtons();

		expect(log).toHaveBeenCalledTimes(1);
		expect(log).toHaveBeenCalledWith('boom');
	});

	it('AC4: logs a non-Error rejection from fetchTranslations exactly once with that value', async () => {
		mockGetAppsLanguages.mockRejectedValueOnce('boom');

		await useAppsStore.getState().fetchTranslations();

		expect(log).toHaveBeenCalledTimes(1);
		expect(log).toHaveBeenCalledWith('boom');
	});

	it.each(ALL_STATUSES)('status %i from fetchActionButtons is logged iff it is not 401, 403 or 404', async status => {
		const error = new AppsApiError(`Status ${status}`, status);
		mockGetAppActionButtons.mockRejectedValueOnce(error);

		await useAppsStore.getState().fetchActionButtons();

		if (SILENCED_STATUSES.includes(status)) {
			expect(log).not.toHaveBeenCalled();
		} else {
			expect(log).toHaveBeenCalledTimes(1);
			expect(log).toHaveBeenCalledWith(error);
		}
	});

	it.each([
		['fetchActionButtons', 'getAppActionButtons', 500],
		['fetchActionButtons', 'getAppActionButtons', 401],
		['fetchTranslations', 'getAppsLanguages', 500],
		['fetchTranslations', 'getAppsLanguages', 401]
	] as const)('P3: %s (%s) with status %i keeps state and resolves', async (action, mock, status) => {
		const store = useAppsStore.getState();
		await store.fetchActionButtons();
		await store.fetchTranslations();
		const seededButtons = useAppsStore.getState().actionButtons;
		const seededTranslations = useAppsStore.getState().translations;
		expect(seededButtons).toHaveLength(1);
		expect(seededTranslations).not.toEqual({});

		const fetchMock = mock === 'getAppActionButtons' ? mockGetAppActionButtons : mockGetAppsLanguages;
		fetchMock.mockRejectedValueOnce(new AppsApiError('Failure', status));

		await expect(useAppsStore.getState()[action]()).resolves.toBeUndefined();

		expect(useAppsStore.getState().actionButtons).toEqual(seededButtons);
		expect(useAppsStore.getState().translations).toEqual(seededTranslations);
	});
});
