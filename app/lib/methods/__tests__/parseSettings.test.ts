import { _prepareSettings, parseSettings } from '../parseSettings';

describe('parseSettings', () => {
	it('maps each setting id to the value of its declared type', () => {
		const settings = [
			{ _id: 'Site_Name', valueAsString: 'Rocket.Chat' },
			{ _id: 'UI_Use_Real_Name', valueAsBoolean: true }
		];

		expect(parseSettings(settings)).toEqual({ Site_Name: 'Rocket.Chat', UI_Use_Real_Name: true });
	});

	it('leaves settings without a default undefined', () => {
		expect(parseSettings([{ _id: 'Unknown_Setting', valueAsString: 'x' }])).toEqual({ Unknown_Setting: undefined });
	});

	it('expands mute_unmute in Hide_System_Messages and keeps the order', () => {
		const settings = [{ _id: 'Hide_System_Messages', valueAsArray: ['uj', 'mute_unmute', 'ul'] }];

		expect(parseSettings(settings)).toEqual({ Hide_System_Messages: ['uj', 'user-muted', 'user-unmuted', 'ul'] });
	});
});

describe('parseSettings - map view', () => {
	it('P11: keeps MapView_Enabled as a boolean and MapView_GMapsAPIKey as a string', () => {
		const settings = [
			{ _id: 'MapView_Enabled', valueAsBoolean: true },
			{ _id: 'MapView_GMapsAPIKey', valueAsString: 'AIza-key' }
		];

		expect(parseSettings(settings)).toEqual({ MapView_Enabled: true, MapView_GMapsAPIKey: 'AIza-key' });
	});

	it('P11: keeps a false MapView_Enabled and an empty key (not dropped as undefined)', () => {
		const settings = [
			{ _id: 'MapView_Enabled', valueAsBoolean: false },
			{ _id: 'MapView_GMapsAPIKey', valueAsString: '' }
		];

		expect(parseSettings(settings)).toEqual({ MapView_Enabled: false, MapView_GMapsAPIKey: '' });
	});

	it('P11: _prepareSettings keeps both settings for the live-update path', () => {
		const prepared = _prepareSettings([
			{ _id: 'MapView_Enabled', value: true },
			{ _id: 'MapView_GMapsAPIKey', value: 'AIza-key' },
			{ _id: 'Not_Allowlisted', value: 'x' }
		]);

		expect(prepared.map((setting: any) => setting._id)).toEqual(['MapView_Enabled', 'MapView_GMapsAPIKey']);
		expect(prepared[0].valueAsBoolean).toBe(true);
		expect(prepared[1].valueAsString).toBe('AIza-key');
	});
});
