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

	it('rejects another host', () => {
		expect(isPexipCallNavigation('https://evil.example.com/', [CALL_URL])).toBe(false);
	});

	it('rejects a host that only starts with the call host', () => {
		expect(isPexipCallNavigation('https://pexip.example.com.evil.net/', [CALL_URL])).toBe(false);
	});

	it('rejects plain http on the call host', () => {
		expect(isPexipCallNavigation('http://pexip.example.com/webapp', [CALL_URL])).toBe(false);
	});

	it('allows about:blank', () => {
		expect(isPexipCallNavigation('about:blank', [CALL_URL])).toBe(true);
	});

	it('rejects other schemes', () => {
		expect(isPexipCallNavigation('tel:123', [CALL_URL])).toBe(false);
	});

	it('ignores missing call urls', () => {
		expect(isPexipCallNavigation('https://pexip.example.com/', [null, undefined])).toBe(false);
	});
});
