import { useSetting } from './useSetting';

export const useStaticMapApiKey = (): string => ((useSetting('MapView_GMapsAPIKey') as string | undefined) ?? '').trim();
