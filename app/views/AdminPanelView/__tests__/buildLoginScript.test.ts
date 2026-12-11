import { buildLoginScript, buildStoreCredentialsScript } from '../buildLoginScript';

const server = 'https://open.rocket.chat';

type TFakeWindow = Record<string, any> & { location: { origin: string } };

const createWindow = (origin = server): TFakeWindow => ({ location: { origin } });

const run = (script: string, fakeWindow: TFakeWindow) => {
	new Function('window', script)(fakeWindow);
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
		run(buildLoginScript({ server, token: 'token-abc' }), { ...createWindow(), Meteor: { loginWithToken } });
		expect(loginWithToken).toHaveBeenCalledTimes(1);
		expect(loginWithToken.mock.calls[0][0]).toBe('token-abc');
	});

	it('waits for Meteor when the page bundle has not evaluated yet', () => {
		const fakeWindow = createWindow();
		run(buildLoginScript({ server, token: 'token-abc' }), fakeWindow);
		expect(loginWithToken).not.toHaveBeenCalled();

		jest.advanceTimersByTime(500);
		expect(loginWithToken).not.toHaveBeenCalled();

		fakeWindow.Meteor = { loginWithToken };
		jest.advanceTimersByTime(100);
		expect(loginWithToken).toHaveBeenCalledTimes(1);
		expect(loginWithToken.mock.calls[0][0]).toBe('token-abc');
	});

	it('stops polling instead of looping forever when Meteor never appears', () => {
		run(buildLoginScript({ server, token: 'token-abc' }), createWindow());
		jest.advanceTimersByTime(60000);
		expect(jest.getTimerCount()).toBe(0);
		expect(loginWithToken).not.toHaveBeenCalled();
	});

	it('escapes the token so it cannot break out of the script literal', () => {
		run(buildLoginScript({ server, token: 'it\'s"\n' }), { ...createWindow(), Meteor: { loginWithToken } });
		expect(loginWithToken.mock.calls[0][0]).toBe('it\'s"\n');
	});

	it('does not hand the token to a page on another origin', () => {
		run(buildLoginScript({ server, token: 'token-abc' }), {
			...createWindow('https://other.example'),
			Meteor: { loginWithToken }
		});
		expect(loginWithToken).not.toHaveBeenCalled();
	});

	it('logs in on a server installed under a path', () => {
		run(buildLoginScript({ server: `${server}/chat`, token: 'token-abc' }), { ...createWindow(), Meteor: { loginWithToken } });
		expect(loginWithToken).toHaveBeenCalledTimes(1);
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

	const credentials = { server, userId: 'uid1', token: 'token-abc' };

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
