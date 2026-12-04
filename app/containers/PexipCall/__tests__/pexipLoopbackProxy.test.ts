import { NativeModules } from 'react-native';

import log from '~/lib/methods/helpers/log';
import {
	getHttpsOrigin,
	isTlsError,
	isUntrustedOrigin,
	markUntrustedOrigin,
	startPexipLoopbackProxy,
	stopPexipLoopbackProxy
} from '../pexipLoopbackProxy';

jest.mock('~/lib/methods/helpers/log', () => jest.fn());

const callUrl = 'https://conference.example.com//webapp/conference?conference=abc&join=1&name=Otavio+Stasiak';

describe('pexipLoopbackProxy', () => {
	const start = jest.fn();
	const stop = jest.fn();

	beforeEach(() => {
		jest.clearAllMocks();
		NativeModules.PexipProxy = { start, stop };
	});

	afterAll(() => {
		delete NativeModules.PexipProxy;
	});

	describe('isTlsError', () => {
		it('matches the NSURLError server certificate codes', () => {
			expect(isTlsError(-1200)).toBe(true);
			expect(isTlsError(-1202)).toBe(true);
			expect(isTlsError(-1204)).toBe(true);
		});

		it('ignores other failures', () => {
			expect(isTlsError(-1009)).toBe(false);
			expect(isTlsError(-1205)).toBe(false);
			expect(isTlsError(0)).toBe(false);
			expect(isTlsError(undefined)).toBe(false);
			expect(isTlsError('-1200')).toBe(false);
		});
	});

	describe('getHttpsOrigin', () => {
		it('extracts scheme, host and port', () => {
			expect(getHttpsOrigin('https://conference.example.com:8443/webapp/x?y=1')).toBe('https://conference.example.com:8443');
			expect(getHttpsOrigin(callUrl)).toBe('https://conference.example.com');
		});

		it('rejects non-https urls', () => {
			expect(getHttpsOrigin('http://conference.example.com/webapp')).toBeNull();
			expect(getHttpsOrigin('conference.example.com/webapp')).toBeNull();
		});

		it('only matches https at the start of the url', () => {
			expect(getHttpsOrigin('javascript:alert(1)//https://conference.example.com')).toBeNull();
			expect(getHttpsOrigin('http://x.example.com/?next=https://conference.example.com')).toBeNull();
		});

		it('accepts an uppercase scheme', () => {
			expect(getHttpsOrigin('HTTPS://Conference.Example.com/webapp')).toBe('HTTPS://Conference.Example.com');
		});

		it('ends the host at a query or fragment', () => {
			expect(getHttpsOrigin('https://conference.example.com?conference=1')).toBe('https://conference.example.com');
			expect(getHttpsOrigin('https://conference.example.com#section')).toBe('https://conference.example.com');
		});

		it('returns null without a host', () => {
			expect(getHttpsOrigin('https://')).toBeNull();
			expect(getHttpsOrigin('')).toBeNull();
		});
	});

	describe('untrusted origins', () => {
		it('matches a marked origin on any path, ignoring case', () => {
			markUntrustedOrigin('https://Self-Signed.example.com/webapp/a');
			expect(isUntrustedOrigin('https://self-signed.example.com/other?x=1')).toBe(true);
			expect(isUntrustedOrigin('https://SELF-SIGNED.EXAMPLE.COM/webapp')).toBe(true);
		});

		it('does not match an origin that was never marked', () => {
			markUntrustedOrigin('https://marked.example.com/a');
			expect(isUntrustedOrigin('https://unmarked.example.com/a')).toBe(false);
			expect(isUntrustedOrigin('https://marked.example.com:8443/a')).toBe(false);
		});

		it('ignores non-https urls', () => {
			markUntrustedOrigin('http://plain.example.com/a');
			expect(isUntrustedOrigin('http://plain.example.com/a')).toBe(false);
			expect(isUntrustedOrigin('https://plain.example.com/a')).toBe(false);
		});

		it('is false without the native proxy', () => {
			markUntrustedOrigin('https://no-proxy.example.com/a');
			delete NativeModules.PexipProxy;
			expect(isUntrustedOrigin('https://no-proxy.example.com/a')).toBe(false);
		});
	});

	describe('startPexipLoopbackProxy', () => {
		it('rewrites the url onto the local origin and keeps the rest intact', async () => {
			start.mockResolvedValue('http://127.0.0.1:54321');
			await expect(startPexipLoopbackProxy(callUrl)).resolves.toBe(
				'http://127.0.0.1:54321//webapp/conference?conference=abc&join=1&name=Otavio+Stasiak'
			);
			expect(start).toHaveBeenCalledWith('https://conference.example.com');
		});

		it('returns null and logs when the native module fails', async () => {
			const error = new Error('bind failed');
			start.mockRejectedValue(error);
			await expect(startPexipLoopbackProxy(callUrl)).resolves.toBeNull();
			expect(log).toHaveBeenCalledWith(error);
		});

		it('returns null without logging when the proxy was stopped while starting', async () => {
			start.mockRejectedValue({ code: 'pexip_proxy_stopped' });
			await expect(startPexipLoopbackProxy(callUrl)).resolves.toBeNull();
			expect(log).not.toHaveBeenCalled();
		});

		it('maps a url with a query right after the host', async () => {
			start.mockResolvedValue('http://127.0.0.1:54321');
			await expect(startPexipLoopbackProxy('https://conference.example.com?c=1#f')).resolves.toBe('http://127.0.0.1:54321?c=1#f');
		});

		it('returns null for non-https urls without touching native', async () => {
			await expect(startPexipLoopbackProxy('http://conference.example.com/webapp')).resolves.toBeNull();
			expect(start).not.toHaveBeenCalled();
		});

		it('does nothing on android', async () => {
			let androidProxy:
				| { startPexipLoopbackProxy: typeof startPexipLoopbackProxy; stopPexipLoopbackProxy: typeof stopPexipLoopbackProxy }
				| undefined;
			let androidLog: jest.Mock | undefined;
			jest.isolateModules(() => {
				jest.doMock('~/lib/methods/helpers/deviceInfo', () => ({ isIOS: false }));
				androidProxy = jest.requireActual('../pexipLoopbackProxy');
				androidLog = jest.requireMock('~/lib/methods/helpers/log');
			});
			await expect(androidProxy!.startPexipLoopbackProxy(callUrl)).resolves.toBeNull();
			androidProxy!.stopPexipLoopbackProxy();
			expect(start).not.toHaveBeenCalled();
			expect(stop).not.toHaveBeenCalled();
			expect(androidLog).not.toHaveBeenCalled();
		});
	});

	it('stop forwards to native', () => {
		stopPexipLoopbackProxy();
		expect(stop).toHaveBeenCalledTimes(1);
	});
});
