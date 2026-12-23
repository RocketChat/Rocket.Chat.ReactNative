import { formatLastMessage } from './formatLastMessage';
import { SubscriptionType } from '~/definitions/ISubscription';

const base = {
	showLastMessage: true,
	username: 'me',
	type: SubscriptionType.CHANNEL
} as const;

const lastMessage = (u: { _id: string; username?: string; name?: string }) => ({ msg: 'hello', u }) as any;

describe('formatLastMessage sender prefix', () => {
	it('uses the real name when the setting is on and the sender has one', () => {
		expect(
			formatLastMessage({
				...base,
				useRealName: true,
				lastMessage: lastMessage({ _id: 'u1', username: 'jdoe', name: 'John Doe' })
			})
		).toBe('John Doe: hello');
	});

	it('falls back to the username when the setting is on but the sender has no name', () => {
		// e.g. an omnichannel visitor that registered without a name
		expect(formatLastMessage({ ...base, useRealName: true, lastMessage: lastMessage({ _id: 'v1', username: 'guest-12' }) })).toBe(
			'guest-12: hello'
		);
	});

	it('falls back to the username when the sender name is an empty string', () => {
		expect(
			formatLastMessage({ ...base, useRealName: true, lastMessage: lastMessage({ _id: 'v1', username: 'guest-12', name: '' }) })
		).toBe('guest-12: hello');
	});

	it('uses the username when the setting is off', () => {
		expect(
			formatLastMessage({
				...base,
				useRealName: false,
				lastMessage: lastMessage({ _id: 'u1', username: 'jdoe', name: 'John Doe' })
			})
		).toBe('jdoe: hello');
	});
});
