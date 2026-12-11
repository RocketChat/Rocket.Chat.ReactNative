import { buildLoginScript, buildSessionSeedScript } from '../buildLoginScript';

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

describe('buildSessionSeedScript', () => {
	const baseUrl = 'https://open.rocket.chat';
	let stored: Record<string, string>;

	const runOn = (origin: string, seed: Parameters<typeof buildSessionSeedScript>[0]) => {
		(globalThis as any).location = { origin };
		new Function(buildSessionSeedScript(seed))();
	};

	beforeEach(() => {
		stored = {};
		(globalThis as any).localStorage = {
			setItem: (key: string, value: string) => {
				stored[key] = value;
			}
		};
	});

	afterEach(() => {
		delete (globalThis as any).location;
		delete (globalThis as any).localStorage;
	});

	it('stores the session where the 9.x web client restores it from', () => {
		runOn(baseUrl, { baseUrl, userId: 'user-1', token: 'token-abc' });
		expect(stored).toEqual({ 'Meteor.userId': 'user-1', 'Meteor.loginToken': 'token-abc' });
	});

	it.each([
		['a trailing slash', 'https://open.rocket.chat/'],
		['a sub path', 'https://open.rocket.chat/chat'],
		['capital letters', 'https://Open.Rocket.Chat']
	])('recognises the workspace when its URL has %s', (_, workspaceUrl) => {
		runOn(baseUrl, { baseUrl: workspaceUrl, userId: 'user-1', token: 'token-abc' });
		expect(stored['Meteor.loginToken']).toBe('token-abc');
	});

	it.each([
		['another site', 'https://example.com'],
		['a host that merely starts with the workspace host', 'https://open.rocket.chat.example.com'],
		['the same host over http', 'http://open.rocket.chat'],
		['the same host on another port', 'https://open.rocket.chat:8443']
	])('does not leak the session to %s', (_, origin) => {
		runOn(origin, { baseUrl, userId: 'user-1', token: 'token-abc' });
		expect(stored).toEqual({});
	});

	it.each([
		['token', { baseUrl, userId: 'user-1' }],
		['user id', { baseUrl, token: 'token-abc' }],
		['readable workspace URL', { baseUrl: 'not a url', userId: 'user-1', token: 'token-abc' }]
	])('stores nothing when the %s is missing', (_, seed) => {
		runOn(baseUrl, seed);
		expect(stored).toEqual({});
	});

	it('does not throw when storage is blocked', () => {
		(globalThis as any).localStorage = {
			setItem: () => {
				throw new Error('SecurityError');
			}
		};
		expect(() => runOn(baseUrl, { baseUrl, userId: 'user-1', token: 'token-abc' })).not.toThrow();
	});

	it('escapes the values so they cannot break out of the script literal', () => {
		runOn(baseUrl, { baseUrl, userId: 'u\'1"\n', token: 'it\'s"\n' });
		expect(stored).toEqual({ 'Meteor.userId': 'u\'1"\n', 'Meteor.loginToken': 'it\'s"\n' });
	});
});
