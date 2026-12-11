import { buildLoginScript, buildStoreCredentialsScript } from '../buildLoginScript';

const run = (token?: string) => {
	new Function(buildLoginScript(token))();
};

describe('buildLoginScript', () => {
	let loginWithToken: jest.Mock;

	beforeEach(() => {
		jest.useFakeTimers();
		loginWithToken = jest.fn();
		delete (globalThis as any).Meteor;
	});

	afterEach(() => {
		jest.useRealTimers();
		delete (globalThis as any).Meteor;
	});

	it('logs in immediately when Meteor is already available', () => {
		(globalThis as any).Meteor = { loginWithToken };
		run('token-abc');
		expect(loginWithToken).toHaveBeenCalledTimes(1);
		expect(loginWithToken.mock.calls[0][0]).toBe('token-abc');
	});

	it('waits for Meteor when the page bundle has not evaluated yet', () => {
		run('token-abc');
		expect(loginWithToken).not.toHaveBeenCalled();

		jest.advanceTimersByTime(500);
		expect(loginWithToken).not.toHaveBeenCalled();

		(globalThis as any).Meteor = { loginWithToken };
		jest.advanceTimersByTime(100);
		expect(loginWithToken).toHaveBeenCalledTimes(1);
		expect(loginWithToken.mock.calls[0][0]).toBe('token-abc');
	});

	it('stops polling instead of looping forever when Meteor never appears', () => {
		run('token-abc');
		jest.advanceTimersByTime(60000);
		expect(jest.getTimerCount()).toBe(0);
		expect(loginWithToken).not.toHaveBeenCalled();
	});

	it('escapes the token so it cannot break out of the script literal', () => {
		(globalThis as any).Meteor = { loginWithToken };
		run('it\'s"\n');
		expect(loginWithToken.mock.calls[0][0]).toBe('it\'s"\n');
	});
});

const runBeforePageLoad = (
	script: string,
	{ initial = {}, throwOnWrite = false }: { initial?: Record<string, string>; throwOnWrite?: boolean } = {}
) => {
	const stored: Record<string, string> = { ...initial };
	const fakeWindow = {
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
	// eslint-disable-next-line no-new-func
	new Function('window', script)(fakeWindow);
	return stored;
};

describe('buildStoreCredentialsScript', () => {
	it('stores the session keys the 9.x web client resumes from on page load', () => {
		const stored = runBeforePageLoad(buildStoreCredentialsScript({ userId: 'uid1', token: 'token-abc' }));
		expect(stored['Meteor.userId']).toBe('uid1');
		expect(stored['Meteor.loginToken']).toBe('token-abc');
	});

	it('replaces a session left by an earlier visit, including an expiry that would log the new one out', () => {
		const stored = runBeforePageLoad(buildStoreCredentialsScript({ userId: 'uid1', token: 'token-abc' }), {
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
		const stored = runBeforePageLoad(buildStoreCredentialsScript({ userId: 'uid1', token }));
		expect(stored['Meteor.loginToken']).toBe(token);
		expect((globalThis as any).pwned).toBeUndefined();
	});

	it('leaves the page usable when storage is disabled', () => {
		expect(() =>
			runBeforePageLoad(buildStoreCredentialsScript({ userId: 'uid1', token: 'token-abc' }), { throwOnWrite: true })
		).not.toThrow();
	});
});
