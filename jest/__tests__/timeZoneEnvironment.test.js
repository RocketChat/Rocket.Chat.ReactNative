jest.mock(
	'jest-expo/src/preset/nativeEnvironment',
	() =>
		class {
			async setup() {}
			async teardown() {}
		}
);

const TimeZoneEnvironment = require('../timeZoneEnvironment');

const environment = () => new TimeZoneEnvironment({ projectConfig: { testEnvironmentOptions: { timeZone: 'Asia/Kolkata' } } });

describe('TimeZoneEnvironment', () => {
	const original = process.env.TZ;

	afterEach(() => {
		if (original === undefined) {
			delete process.env.TZ;
		} else {
			process.env.TZ = original;
		}
	});

	test('sets the configured time zone for the file', async () => {
		const env = environment();
		await env.setup();

		expect(process.env.TZ).toBe('Asia/Kolkata');
	});

	test('restores the previous time zone', async () => {
		process.env.TZ = 'America/Sao_Paulo';
		const env = environment();
		await env.setup();
		await env.teardown();

		expect(process.env.TZ).toBe('America/Sao_Paulo');
	});

	test('leaves TZ unset when it was unset', async () => {
		delete process.env.TZ;
		const env = environment();
		await env.setup();
		await env.teardown();

		expect('TZ' in process.env).toBe(false);
	});
});
