import { defaultSettings } from '~/lib/constants/defaultSettings';

interface ISettingDefinition {
	type: 'valueAsString' | 'valueAsBoolean' | 'valueAsNumber' | 'valueAsArray' | null;
}

const settingDefinitions: Record<string, ISettingDefinition | undefined> = defaultSettings;

export const getSettingDefinition = (settingId: string): ISettingDefinition | undefined => settingDefinitions[settingId];
