import { type IPreferences } from '~/definitions/IPreferences';
import userPreferences from './userPreferences';

const SORT_PREFS_KEY = 'RC_SORT_PREFS_KEY';

export function getSortPreferences() {
	return userPreferences.getMap(SORT_PREFS_KEY) as Partial<IPreferences> | null;
}

export function saveSortPreference(param: Partial<IPreferences>) {
	const prefs = { ...getSortPreferences(), ...param };
	return userPreferences.setMap(SORT_PREFS_KEY, prefs);
}
