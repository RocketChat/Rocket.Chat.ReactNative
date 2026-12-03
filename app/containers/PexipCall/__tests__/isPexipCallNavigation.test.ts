import { isPexipCallNavigation } from '../isPexipCallNavigation';

const CALL_URL = 'https://pexip.example.com/webapp/m/room?callType=video';
const LOOPBACK_URL = 'http://127.0.0.1:52011/webapp/m/room?callType=video';

describe('isPexipCallNavigation', () => {
	it('allows pages on the call origin', () => {
		expect(isPexipCallNavigation('https://pexip.example.com/webapp/conference', [CALL_URL])).toBe(true);
	});

	it('compares the origin without case', () => {
		expect(isPexipCallNavigation('HTTPS://Pexip.Example.com/x', [CALL_URL])).toBe(true);
	});

	it('allows the loopback origin serving the call', () => {
		expect(isPexipCallNavigation('http://127.0.0.1:52011/webapp/conference', [CALL_URL, LOOPBACK_URL])).toBe(true);
	});

	it('rejects another port on loopback', () => {
		expect(isPexipCallNavigation('http://127.0.0.1:9999/', [CALL_URL, LOOPBACK_URL])).toBe(false);
	});

	it('treats an explicit default port as the same origin', () => {
		expect(isPexipCallNavigation('https://pexip.example.com/webapp', ['https://pexip.example.com:443/webapp/m/room'])).toBe(true);
		expect(isPexipCallNavigation('https://pexip.example.com:443/webapp', [CALL_URL])).toBe(true);
	});

	it('rejects another port on the call host', () => {
		expect(isPexipCallNavigation('https://pexip.example.com:8443/webapp', [CALL_URL])).toBe(false);
	});

	it('rejects a userinfo prefix that spoofs the call host', () => {
		expect(isPexipCallNavigation('https://pexip.example.com@evil.net/', [CALL_URL])).toBe(false);
	});

	it('rejects another host', () => {
		expect(isPexipCallNavigation('https://evil.example.com/', [CALL_URL])).toBe(false);
	});

	it('rejects a host that only starts with the call host', () => {
		expect(isPexipCallNavigation('https://pexip.example.com.evil.net/', [CALL_URL])).toBe(false);
	});

	it('rejects plain http on the call host', () => {
		expect(isPexipCallNavigation('http://pexip.example.com/webapp', [CALL_URL])).toBe(false);
	});

	it.each(['about:blank', 'blob:https://pexip.example.com/1234', 'data:text/plain,hi'])('allows %s', target => {
		expect(isPexipCallNavigation(target, [CALL_URL])).toBe(true);
	});

	it('rejects a call origin that is not at the start of the url', () => {
		expect(isPexipCallNavigation('javascript:alert(1)//https://pexip.example.com/', [CALL_URL])).toBe(false);
	});

	it('rejects an about: that is not the scheme', () => {
		expect(isPexipCallNavigation('https://evil.example.com/?x=about:', [CALL_URL])).toBe(false);
	});

	it('rejects a target without origin even when a call url has none', () => {
		expect(isPexipCallNavigation('tel:1', ['not-a-url'])).toBe(false);
	});

	it.each(['https://pexip.example.com?x=1', 'https://pexip.example.com#frag'])('allows %s on the call origin', target => {
		expect(isPexipCallNavigation(target, [CALL_URL])).toBe(true);
	});

	it('rejects other schemes', () => {
		expect(isPexipCallNavigation('tel:123', [CALL_URL])).toBe(false);
	});

	it('ignores missing call urls', () => {
		expect(isPexipCallNavigation('https://pexip.example.com/', [null, undefined])).toBe(false);
	});
});
