import { getSettingDefinition } from './helpers/getSettingDefinition';

export function parseSettings(settings: any) {
	return settings.reduce((ret: any, item: any) => {
		const definition = getSettingDefinition(item._id);
		ret[item._id] = definition && item[definition.type ?? 'value'];
		if (item._id === 'Hide_System_Messages') {
			ret[item._id] = ret[item._id].flatMap((value: any) => (value === 'mute_unmute' ? ['user-muted', 'user-unmuted'] : [value]));
		}
		return ret;
	}, {});
}

export function _prepareSettings(settings: any) {
	return settings
		.map((setting: any) => {
			const definition = getSettingDefinition(setting._id);
			if (!definition) {
				return undefined;
			}
			if (definition.type) {
				setting[definition.type] = setting.value;
			}
			return setting;
		})
		.filter(Boolean);
}
