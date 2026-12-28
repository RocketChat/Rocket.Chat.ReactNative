import { Linking } from 'react-native';

import { openLocationInMaps } from '../location';
import log from '../log';

jest.mock('../log', () => ({
	__esModule: true,
	default: jest.fn()
}));

const mockLog = log as jest.Mock;

describe('openLocationInMaps fallback', () => {
	afterEach(() => {
		jest.restoreAllMocks();
		mockLog.mockClear();
	});

	it('logs the web fallback failure when every maps URL is rejected', async () => {
		const webError = new Error('no browser');
		jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no maps app')).mockRejectedValueOnce(webError);

		await openLocationInMaps({ latitude: 1, longitude: 2 }, 'Shared location');

		expect(mockLog).toHaveBeenCalledTimes(1);
		expect(mockLog).toHaveBeenCalledWith(webError);
	});
});
