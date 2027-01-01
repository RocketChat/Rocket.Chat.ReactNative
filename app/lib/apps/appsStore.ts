import { create } from 'zustand';

import { type IAppActionButton, type TAppTranslations } from './definitions';
import { normalizeLanguage } from './translations';
import { compareServerVersion } from '~/lib/methods/helpers/compareServerVersion';
import log from '~/lib/methods/helpers/log';
import { AppsApiError, getAppActionButtons, getAppsLanguages } from '~/lib/services/appsApiFetch';
import { store as reduxStore } from '~/lib/store/auxStore';

type TAppsState = {
	actionButtons: IAppActionButton[];
	translations: TAppTranslations;
};

type TAppsActions = {
	fetchActionButtons: () => Promise<void>;
	retrySkippedActionButtons: () => Promise<void>;
	fetchTranslations: () => Promise<void>;
	refreshAfterLogin: () => Promise<void>;
	reset: () => void;
};

const initialState: TAppsState = {
	actionButtons: [],
	translations: {}
};

const serverHasActionButtons = () => compareServerVersion(reduxStore.getState().server.version, 'greaterThanOrEqualTo', '4.3.0');

const logUnlessAppsUnavailable = (e: unknown) => {
	if (e instanceof AppsApiError && e.status === 404) {
		return;
	}
	log(e);
};

let actionButtonsRequest = 0;
let actionButtonsSkipped = false;
let translationsRequest = 0;
let translationsLoaded = false;
let labelsMissingAfterDownload: string[] = [];

const findUntranslatedLabels = ({ actionButtons, translations }: TAppsState) =>
	actionButtons
		.filter(({ appId, labelI18n }) => !Object.values(translations[appId] ?? {}).some(keys => keys?.[labelI18n]))
		.map(({ appId, labelI18n }) => `${appId}/${labelI18n}`);

export const useAppsStore = create<TAppsState & TAppsActions>((set, get) => ({
	...initialState,

	fetchActionButtons: async () => {
		actionButtonsSkipped = !serverHasActionButtons();
		if (actionButtonsSkipped) {
			return;
		}
		const current = ++actionButtonsRequest;
		try {
			const actionButtons = await getAppActionButtons();
			if (current === actionButtonsRequest) set({ actionButtons });
		} catch (e) {
			logUnlessAppsUnavailable(e);
		}
	},

	retrySkippedActionButtons: async () => {
		if (actionButtonsSkipped) {
			await get().fetchActionButtons();
		}
	},

	fetchTranslations: async () => {
		const current = ++translationsRequest;
		translationsLoaded = false;
		try {
			const { apps } = await getAppsLanguages();
			const translations = apps.reduce<TAppTranslations>((acc, { id, languages }) => {
				acc[id] = Object.fromEntries(
					Object.entries(languages ?? {}).map(([language, keys]) => [normalizeLanguage(language), keys])
				);
				return acc;
			}, {});
			if (current === translationsRequest) {
				translationsLoaded = true;
				set({ translations });
			}
		} catch (e) {
			logUnlessAppsUnavailable(e);
		}
	},

	refreshAfterLogin: async () => {
		const { fetchActionButtons, fetchTranslations } = get();
		if (translationsLoaded) {
			await fetchActionButtons();
			if (findUntranslatedLabels(get()).every(label => labelsMissingAfterDownload.includes(label))) {
				return;
			}
			await fetchTranslations();
		} else {
			await Promise.all([fetchActionButtons(), fetchTranslations()]);
		}
		labelsMissingAfterDownload = findUntranslatedLabels(get());
	},

	reset: () => {
		actionButtonsRequest += 1;
		actionButtonsSkipped = false;
		translationsRequest += 1;
		translationsLoaded = false;
		set(initialState);
	}
}));

export const onAppsStreamData = (ddpMessage: { fields?: { args?: [[string, unknown[]]] } }) => {
	const [event] = ddpMessage?.fields?.args?.[0] || [];
	const { fetchActionButtons, fetchTranslations } = useAppsStore.getState();
	if (event === 'actions/changed') {
		fetchActionButtons();
	}
	if (event === 'app/added' || event === 'app/updated' || event === 'app/removed') {
		fetchActionButtons();
		fetchTranslations();
	}
};
