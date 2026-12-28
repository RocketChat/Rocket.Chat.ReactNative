import { type Action } from 'redux';

import { type IPreferences } from '../definitions/IPreferences';
import { SORT_PREFERENCES } from './actionsTypes';

interface ISetAllPreferences extends Action {
	preferences: Partial<IPreferences> | null;
}

interface ISetPreference extends Action {
	preference: Partial<IPreferences>;
}

export type TActionSortPreferences = ISetAllPreferences & ISetPreference;

export function setAllPreferences(preferences: Partial<IPreferences> | null): ISetAllPreferences {
	return {
		type: SORT_PREFERENCES.SET_ALL,
		preferences
	};
}

export function setPreference(preference: Partial<IPreferences>): ISetPreference {
	return {
		type: SORT_PREFERENCES.SET,
		preference
	};
}
