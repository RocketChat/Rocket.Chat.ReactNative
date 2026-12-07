import { buildPermalinkChannel, buildPermalinkMessage } from './getPermalinks';
import { SubscriptionType } from '~/definitions/ISubscription';

describe('buildPermalinkChannel', () => {
	test('name with spaces', () => {
		expect(
			buildPermalinkChannel('https://server.com', { name: 'name with spaces', rid: '123', t: SubscriptionType.CHANNEL })
		).toBe('https://server.com/channel/name%20with%20spaces');
		expect(buildPermalinkChannel('https://server.com', { name: 'name with spaces', rid: '123', t: SubscriptionType.GROUP })).toBe(
			'https://server.com/group/name%20with%20spaces'
		);
		expect(
			buildPermalinkChannel('https://server.com', { name: 'name with spaces', rid: '123', t: SubscriptionType.DIRECT })
		).toBe('https://server.com/direct/name%20with%20spaces');
	});
});

describe('buildPermalinkMessage', () => {
	test('group chat', () => {
		expect(
			buildPermalinkMessage('https://server.com', true, { rid: '123', name: 'name', t: SubscriptionType.CHANNEL }, 'zxc')
		).toBe('https://server.com/channel/123?msg=zxc');
		expect(
			buildPermalinkMessage('https://server.com', true, { rid: '123', name: 'name', t: SubscriptionType.GROUP }, 'zxc')
		).toBe('https://server.com/group/123?msg=zxc');
		expect(
			buildPermalinkMessage('https://server.com', true, { rid: '123', name: 'name', t: SubscriptionType.DIRECT }, 'zxc')
		).toBe('https://server.com/direct/123?msg=zxc');
	});

	test('name with spaces', () => {
		expect(
			buildPermalinkMessage(
				'https://server.com',
				false,
				{ rid: '123', name: 'name with spaces', t: SubscriptionType.CHANNEL },
				'zxc'
			)
		).toBe('https://server.com/channel/name%20with%20spaces?msg=zxc');
		expect(
			buildPermalinkMessage(
				'https://server.com',
				false,
				{ rid: '123', name: 'name with spaces', t: SubscriptionType.GROUP },
				'zxc'
			)
		).toBe('https://server.com/group/name%20with%20spaces?msg=zxc');
		expect(
			buildPermalinkMessage(
				'https://server.com',
				false,
				{ rid: '123', name: 'name with spaces', t: SubscriptionType.DIRECT },
				'zxc'
			)
		).toBe('https://server.com/direct/name%20with%20spaces?msg=zxc');
	});
});
