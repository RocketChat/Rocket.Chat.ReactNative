import { buildLoginScript, buildStoreCredentialsScript, getServerOrigin } from '../buildLoginScript';

const server = 'https://open.rocket.chat';
const credentials = { origin: server, userId: 'uid1', token: 'token-abc' };

type TFakeWindow = Record<string, any> & { location: { origin: string } };

const createWindow = (origin = server): TFakeWindow => ({ location: { origin } });

const run = (script: string, fakeWindow: TFakeWindow) => {
	new Function('window', 'URL', script)(fakeWindow, fakeWindow.URL ?? URL);
};

describe('buildLoginScript', () => {
	let loginWithToken: jest.Mock;

	beforeEach(() => {
		jest.useFakeTimers();
		loginWithToken = jest.fn();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('logs in immediately when Meteor is already available', () => {
		run(buildLoginScript(credentials), { ...createWindow(), Meteor: { loginWithToken } });
		expect(loginWithToken).toHaveBeenCalledTimes(1);
		expect(loginWithToken.mock.calls[0][0]).toBe('token-abc');
	});

	it('waits for Meteor when the page bundle has not evaluated yet', () => {
		const fakeWindow = createWindow();
		run(buildLoginScript(credentials), fakeWindow);
		expect(loginWithToken).not.toHaveBeenCalled();

		jest.advanceTimersByTime(500);
		expect(loginWithToken).not.toHaveBeenCalled();

		fakeWindow.Meteor = { loginWithToken };
		jest.advanceTimersByTime(100);
		expect(loginWithToken).toHaveBeenCalledTimes(1);
		expect(loginWithToken.mock.calls[0][0]).toBe('token-abc');
	});

	it('stops polling instead of looping forever when Meteor never appears', () => {
		run(buildLoginScript(credentials), createWindow());
		jest.advanceTimersByTime(60000);
		expect(jest.getTimerCount()).toBe(0);
		expect(loginWithToken).not.toHaveBeenCalled();
	});

	it('escapes the token so it cannot break out of the script literal', () => {
		run(buildLoginScript({ ...credentials, token: 'it\'s"\n' }), { ...createWindow(), Meteor: { loginWithToken } });
		expect(loginWithToken.mock.calls[0][0]).toBe('it\'s"\n');
	});

	it('does not hand the token to a page on another origin', () => {
		run(buildLoginScript(credentials), {
			...createWindow('https://other.example'),
			Meteor: { loginWithToken }
		});
		expect(loginWithToken).not.toHaveBeenCalled();
	});

	it('does not hand the token to another origin that replaces URL to fake the check', () => {
		const fakeWindow = {
			...createWindow('https://other.example'),
			Meteor: { loginWithToken },
			URL: function FakeURL() {
				return { origin: 'https://other.example' };
			}
		};
		run(buildLoginScript(credentials), fakeWindow);
		expect(loginWithToken).not.toHaveBeenCalled();
	});
});

describe('buildStoreCredentialsScript', () => {
	const runBeforePageLoad = (
		script: string,
		{
			origin = server,
			initial = {},
			throwOnWrite = false
		}: { origin?: string; initial?: Record<string, string>; throwOnWrite?: boolean } = {}
	) => {
		const stored: Record<string, string> = { ...initial };
		const fakeWindow: TFakeWindow = {
			...createWindow(origin),
			localStorage: {
				setItem: (key: string, value: string) => {
					if (throwOnWrite) {
						throw new Error('storage disabled');
					}
					stored[key] = value;
				},
				removeItem: (key: string) => {
					delete stored[key];
				}
			}
		};
		run(script, fakeWindow);
		return { stored, fakeWindow };
	};

	it('stores the session keys the 9.x web client resumes from on page load', () => {
		const { stored } = runBeforePageLoad(buildStoreCredentialsScript(credentials));
		expect(stored['Meteor.userId']).toBe('uid1');
		expect(stored['Meteor.loginToken']).toBe('token-abc');
	});

	it('replaces a session left by an earlier visit, including an expiry that would log the new one out', () => {
		const { stored } = runBeforePageLoad(buildStoreCredentialsScript(credentials), {
			initial: {
				'Meteor.userId': 'old-uid',
				'Meteor.loginToken': 'old-token',
				'Meteor.loginTokenExpires': new Date(0).toString()
			}
		});
		expect(stored).toEqual({ 'Meteor.userId': 'uid1', 'Meteor.loginToken': 'token-abc' });
	});

	it('escapes the token so it cannot break out of the script literal', () => {
		const token = `");window.pwned=true;("\n'`;
		const { stored, fakeWindow } = runBeforePageLoad(buildStoreCredentialsScript({ ...credentials, token }));
		expect(stored['Meteor.loginToken']).toBe(token);
		expect(fakeWindow.pwned).toBeUndefined();
	});

	it('does not write the session into a page on another origin', () => {
		const { stored } = runBeforePageLoad(buildStoreCredentialsScript(credentials), { origin: 'https://other.example' });
		expect(stored).toEqual({});
	});

	it('leaves the page usable when storage is disabled', () => {
		expect(() => runBeforePageLoad(buildStoreCredentialsScript(credentials), { throwOnWrite: true })).not.toThrow();
	});
});

describe('getServerOrigin', () => {
	it('drops the path of a server installed under one', () => {
		expect(getServerOrigin('https://open.rocket.chat/chat')).toBe('https://open.rocket.chat');
	});

	it('matches the ASCII origin the web view reports for a Unicode server name', () => {
		expect(getServerOrigin('https://bücher.example')).toBe('https://xn--bcher-kva.example');
	});

	it('returns null for a server URL without a web scheme', () => {
		expect(getServerOrigin('open.rocket.chat/chat')).toBeNull();
	});
});
