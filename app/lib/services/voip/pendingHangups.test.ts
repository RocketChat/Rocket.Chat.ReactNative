import { pendingHangups } from './pendingHangups';

describe('pendingHangups', () => {
	beforeEach(() => {
		pendingHangups.clear();
	});

	it('drainAll returns and clears recorded ids in insertion order', () => {
		pendingHangups.record('call-a');
		pendingHangups.record('call-b');

		expect(pendingHangups.size).toBe(2);
		expect(pendingHangups.drainAll()).toEqual(['call-a', 'call-b']);
		expect(pendingHangups.size).toBe(0);
		expect(pendingHangups.drainAll()).toEqual([]);
	});
});
