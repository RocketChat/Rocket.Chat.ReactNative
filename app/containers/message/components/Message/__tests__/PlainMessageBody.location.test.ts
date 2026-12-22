import { type TAnyMessageModel } from '~/definitions/IMessage';
import { getPlainMessageText } from '../PlainMessageBody';

const plainMessage = (extra: Record<string, unknown> = {}) =>
	({
		id: 'msg-id',
		msg: 'here',
		md: [{ type: 'PARAGRAPH', value: [{ type: 'PLAIN_TEXT', value: 'here' }] }],
		...extra
	}) as unknown as TAnyMessageModel;

describe('getPlainMessageText with a location', () => {
	it('keeps the plain-text fast path for a text message without a location', () => {
		expect(getPlainMessageText(plainMessage())).toBe('here');
	});

	it('skips the fast path when the message also carries a location, so the map renders', () => {
		expect(getPlainMessageText(plainMessage({ location: { type: 'Point', coordinates: [10.5, 20.25] } }))).toBeUndefined();
	});
});
