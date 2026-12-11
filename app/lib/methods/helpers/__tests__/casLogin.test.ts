import { CAS_CALLBACK_MESSAGE, casCallbackScript, getCasCallbackUrl, getCasCredentialToken, isCasCallbackMessage } from '../casLogin';

const server = 'https://server.example';
const ssoToken = 'ssoToken123';
const callbackUrl = `${server}/_cas/${ssoToken}`;
const message = (credentialToken?: unknown) => JSON.stringify({ type: CAS_CALLBACK_MESSAGE, credentialToken });
const run = (pageUrl: string, data: string, serverUrl = server) =>
	getCasCredentialToken({ pageUrl, data, server: serverUrl, ssoToken });

describe('getCasCallbackUrl', () => {
	it('builds the CAS callback url for the workspace', () => {
		expect(getCasCallbackUrl(server, ssoToken)).toBe(callbackUrl);
	});
});

describe('getCasCredentialToken', () => {
	it('returns the token issued by the server', () => {
		expect(run(callbackUrl, message('server-Token_1'))).toBe('server-Token_1');
	});

	it.each([null, undefined, ''])('falls back to the ssoToken when the page has no token (%p)', token => {
		expect(run(callbackUrl, message(token))).toBe(ssoToken);
	});

	it('accepts the callback url with a query, a hash or a trailing slash', () => {
		expect(run(`${callbackUrl}?ticket=ST-1`, message('T'))).toBe('T');
		expect(run(`${callbackUrl}#x`, message('T'))).toBe('T');
		expect(run(`${callbackUrl}/`, message('T'))).toBe('T');
	});

	it('accepts a workspace served under a subpath', () => {
		expect(run(`https://host.example/chat/_cas/${ssoToken}?ticket=ST-1`, message('T'), 'https://host.example/chat')).toBe('T');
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
		expect(run(pageUrl, message('T'))).toBeNull();
	});

	it.each(['not json', 'null', '[]', '"text"', JSON.stringify({ type: 'other', credentialToken: 'T' })])(
		'ignores data that is not a CAS callback message (%p)',
		data => {
			expect(run(callbackUrl, data)).toBeNull();
		}
	);

	it.each([1, {}, ['T'], 'a"b', 'a<b', 'a b', 'a/b'])('ignores an invalid token (%p)', token => {
		expect(run(callbackUrl, message(token))).toBeNull();
	});
});

describe('isCasCallbackMessage', () => {
	it('recognises a CAS callback message', () => {
		expect(isCasCallbackMessage(message('T'))).toBe(true);
		expect(isCasCallbackMessage(message(null))).toBe(true);
	});

	it.each(['not json', 'null', JSON.stringify({ type: 'other' }), 'https://server.example/x'])('ignores %p', data => {
		expect(isCasCallbackMessage(data)).toBe(false);
	});
});

describe('casCallbackScript', () => {
	const runScript = (pathname: string, token: string | null) => {
		const postMessage = jest.fn();
		const window = { location: { pathname }, ReactNativeWebView: { postMessage } };
		const document = { documentElement: { getAttribute: jest.fn(() => token) } };
		const result = new Function('window', 'document', `return eval(${JSON.stringify(casCallbackScript)});`)(window, document);
		return { postMessage, result };
	};

	it('posts the token found on the CAS callback page', () => {
		const { postMessage } = runScript(`/_cas/${ssoToken}`, 'T');
		expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ type: CAS_CALLBACK_MESSAGE, credentialToken: 'T' }));
	});

	it('posts a null token when the page has none', () => {
		const { postMessage } = runScript(`/_cas/${ssoToken}`, null);
		expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ type: CAS_CALLBACK_MESSAGE, credentialToken: null }));
	});

	it('posts nothing outside the CAS callback path', () => {
		const { postMessage, result } = runScript('/login', 'T');
		expect(postMessage).not.toHaveBeenCalled();
		expect(result).toBe(true);
	});
});
