import {
	CAS_CALLBACK_MESSAGE,
	casCallbackScript,
	getCasCredentialToken,
	isCallbackForAttempt,
	parseCasCallbackMessage
} from '../casLogin';

const server = 'https://server.example';
const ssoToken = 'ssoToken123';
const callbackUrl = `${server}/_cas/${ssoToken}`;
const message = (credentialToken?: unknown, href: unknown = callbackUrl) =>
	JSON.stringify({ type: CAS_CALLBACK_MESSAGE, href, credentialToken });
const run = (pageUrl: string, data: string, serverUrl = server) => {
	const parsed = parseCasCallbackMessage(data);
	if (!parsed) {
		throw new Error(`not a CAS callback message: ${data}`);
	}
	return getCasCredentialToken({ pageUrl, message: parsed, server: serverUrl, ssoToken });
};

describe('getCasCredentialToken', () => {
	it('returns the token issued by the server', () => {
		expect(run(callbackUrl, message('server-Token_1'))).toBe('server-Token_1');
	});

	it.each([null, undefined, ''])('falls back to the ssoToken when the page has no token (%p)', token => {
		expect(run(callbackUrl, message(token))).toBe(ssoToken);
	});

	it('accepts the callback url with a query, a hash or a trailing slash', () => {
		expect(run(`${callbackUrl}?ticket=ST-1`, message('T', `${callbackUrl}?ticket=ST-1`))).toBe('T');
		expect(run(`${callbackUrl}#x`, message('T', `${callbackUrl}#x`))).toBe('T');
		expect(run(`${callbackUrl}/`, message('T', `${callbackUrl}/`))).toBe('T');
	});

	it('accepts the callback url with an uppercase scheme and host', () => {
		const upper = `HTTPS://Server.Example/_cas/${ssoToken}`;
		expect(run(upper, message('T', upper))).toBe('T');
	});

	it('accepts a workspace with a non-ASCII host that the WebView reports in punycode', () => {
		const asciiCallback = `https://xn--bcher-kva.example/_cas/${ssoToken}`;
		expect(run('https://xn--bcher-kva.example', message('T', asciiCallback), 'https://bücher.example')).toBe('T');
		expect(run(asciiCallback, message('T', asciiCallback), 'https://bücher.example')).toBe('T');
	});

	it('accepts a workspace served under a subpath', () => {
		const page = `https://host.example/chat/_cas/${ssoToken}?ticket=ST-1`;
		expect(run(page, message('T', page), 'https://host.example/chat')).toBe('T');
	});

	it.each([
		`http://server.example/_cas/${ssoToken}`,
		`https://server.example:8443/_cas/${ssoToken}`,
		`https://server.example.other.com/_cas/${ssoToken}`,
		`https://idp.example/_cas/${ssoToken}`,
		`https://server.example/_cas/${ssoToken}/x`,
		`https://server.example/x/_cas/${ssoToken}`,
		'https://server.example/_cas/otherToken',
		'https://server.example/cas/validate?ticket=ST-1',
		'not a url',
		''
	])('ignores messages sent from %p', pageUrl => {
		expect(run(pageUrl, message('T', pageUrl))).toBeNull();
	});

	it('accepts the message when the WebView reports only the page origin', () => {
		expect(run(server, message('T'))).toBe('T');
		expect(
			run('https://host.example', message('T', `https://host.example/chat/_cas/${ssoToken}`), 'https://host.example/chat')
		).toBe('T');
	});

	it.each([
		`https://server.example/_cas/${ssoToken}/x`,
		`https://server.example/x/_cas/${ssoToken}`,
		'https://server.example/_cas/otherToken',
		'https://server.example/cas/validate?ticket=ST-1',
		'https://server.example/x'
	])('ignores a message from %p even when it reports the callback address', pageUrl => {
		expect(run(pageUrl, message('T'))).toBeNull();
	});

	it.each(['https://idp.example', 'http://server.example', 'https://server.example:8443', ''])(
		'ignores a message whose page origin is %p',
		pageUrl => {
			expect(run(pageUrl, message('T'))).toBeNull();
		}
	);

	it.each([`https://server.example/_cas/otherToken`, `https://idp.example/_cas/${ssoToken}`, 'not a url'])(
		'ignores a message that reports the page address %p',
		href => {
			expect(run(server, message('T', href))).toBeNull();
			expect(run(callbackUrl, message('T', href))).toBeNull();
		}
	);

	it.each([1, {}, ['T'], 'a"b', 'a<b', 'a b', 'a/b'])('ignores an invalid token (%p)', token => {
		expect(run(callbackUrl, message(token))).toBeNull();
	});
});

describe('parseCasCallbackMessage', () => {
	it('reads the page address and token of a CAS callback message', () => {
		expect(parseCasCallbackMessage(message('T'))).toEqual({ href: callbackUrl, credentialToken: 'T' });
		expect(parseCasCallbackMessage(message(null))).toEqual({ href: callbackUrl, credentialToken: null });
	});

	it.each([
		'not json',
		'null',
		'[]',
		'"text"',
		JSON.stringify({ type: 'other', href: callbackUrl }),
		'https://server.example/x',
		message('T', null),
		message('T', 1),
		message('T', [callbackUrl])
	])('ignores %p', data => {
		expect(parseCasCallbackMessage(data)).toBeNull();
	});
});

describe('isCallbackForAttempt', () => {
	const forHref = (href: string) => isCallbackForAttempt({ href, credentialToken: null }, ssoToken);

	it.each([
		callbackUrl,
		`${callbackUrl}/`,
		`${callbackUrl}?ticket=ST-1`,
		`${callbackUrl}#x`,
		`https://idp.example/_cas/${ssoToken}`,
		`https://host.example/chat/_cas/${ssoToken}`
	])('accepts %p', href => {
		expect(forHref(href)).toBe(true);
	});

	it.each([
		'https://idp.example/_cas/login',
		'https://server.example/_cas/otherToken',
		`https://server.example/_cas/${ssoToken}/x`,
		`https://server.example/_cas/x${ssoToken}`,
		`https://server.example/foo/${ssoToken}`,
		`https://server.example/x_cas/${ssoToken}`,
		'https://server.example/login',
		'not a url'
	])('rejects %p', href => {
		expect(forHref(href)).toBe(false);
	});
});

describe('casCallbackScript', () => {
	const runScript = (pathname: string, token: string | null) => {
		const postMessage = jest.fn();
		const window = { location: { pathname, href: `${server}${pathname}` }, ReactNativeWebView: { postMessage } };
		const document = { documentElement: { getAttribute: jest.fn(() => token) } };
		new Function('window', 'document', `return eval(${JSON.stringify(casCallbackScript)});`)(window, document);
		return { postMessage };
	};

	it('posts the token found on the CAS callback page', () => {
		const { postMessage } = runScript(`/_cas/${ssoToken}`, 'T');
		expect(postMessage).toHaveBeenCalledWith(
			JSON.stringify({ type: CAS_CALLBACK_MESSAGE, href: `${server}/_cas/${ssoToken}`, credentialToken: 'T' })
		);
	});

	it('posts a null token when the page has none', () => {
		const { postMessage } = runScript(`/_cas/${ssoToken}`, null);
		expect(postMessage).toHaveBeenCalledWith(
			JSON.stringify({ type: CAS_CALLBACK_MESSAGE, href: `${server}/_cas/${ssoToken}`, credentialToken: null })
		);
	});

	it('reads the token from the data-rc-cas-token attribute', () => {
		const getAttribute = jest.fn(() => 'T');
		const window = {
			location: { pathname: `/_cas/${ssoToken}`, href: callbackUrl },
			ReactNativeWebView: { postMessage: jest.fn() }
		};
		new Function('window', 'document', `return eval(${JSON.stringify(casCallbackScript)});`)(window, {
			documentElement: { getAttribute }
		});
		expect(getAttribute).toHaveBeenCalledWith('data-rc-cas-token');
	});

	it('posts nothing outside the CAS callback path', () => {
		const { postMessage } = runScript('/login', 'T');
		expect(postMessage).not.toHaveBeenCalled();
	});
});
