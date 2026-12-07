import { inquiryReset } from '~/ee/omnichannel/actions/inquiry';
import { selectServerRequest } from '~/actions/server';
import routingConfig, { initialState } from '../routingConfig';

describe('routingConfig reducer', () => {
	it('clears the value when a server selection starts', () => {
		expect(routingConfig({ returnQueue: true }, selectServerRequest('https://new.example', '7.0.0'))).toEqual(initialState);
	});

	it('does not change when the inquiry queue resets', () => {
		expect(routingConfig({ returnQueue: true }, inquiryReset())).toEqual({ returnQueue: true });
	});
});
