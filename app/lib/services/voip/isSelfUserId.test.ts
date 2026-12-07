import { mockedStore } from '~/reducers/mockedStore';
import { initStore } from '~/lib/store/auxStore';
import { setUser } from '~/actions/login';
import { isSelfUserId } from './isSelfUserId';

describe('isSelfUserId', () => {
	beforeAll(() => {
		initStore(mockedStore);
	});

	beforeEach(() => {
		mockedStore.dispatch(setUser({ id: 'me-id', username: 'me' }));
	});

	it('returns true when userId matches logged-in user id', () => {
		expect(isSelfUserId('me-id')).toBe(true);
	});

	it('returns false when userId differs from logged-in user id', () => {
		expect(isSelfUserId('other-id')).toBe(false);
	});
});
