import { parse, type Options } from '@rocket.chat/message-parser';

import { installUrlGlobal } from '../installUrlGlobal';

const parseOptions: Options = { emoticons: true };

const messagesWithLinks = [
	'see https://rocket.chat/docs',
	'see rocket.chat',
	'open localhost:3000 now',
	'mail mailto:someone@rocket.chat',
	'protocol relative //rocket.chat/path',
	'ip http://192.168.0.1:3000/path',
	'[docs](https://docs.rocket.chat)'
];

const nativeUrl = globalThis.URL;

const parseWithNativeUrl = (msg: string) => {
	globalThis.URL = nativeUrl;
	return parse(msg, parseOptions);
};

describe('installUrlGlobal', () => {
	afterEach(() => {
		globalThis.URL = nativeUrl;
	});

	it.each(messagesWithLinks)('parses %p on a runtime without URL as it does with the native URL', msg => {
		const expectedRoot = parseWithNativeUrl(msg);
		Reflect.deleteProperty(globalThis, 'URL');

		installUrlGlobal();

		expect(parse(msg, parseOptions)).toEqual(expectedRoot);
	});

	it('keeps an existing URL global that already has canParse', () => {
		installUrlGlobal();

		expect(globalThis.URL).toBe(nativeUrl);
	});
});
