import { getUidDirectMessage } from '../getUidDirectMessage';
import { store as reduxStore } from '~/lib/store/auxStore';

jest.mock('~/lib/store/auxStore', () => ({
	store: {
		getState: jest.fn()
	}
}));

const REDUX_USER_ID = 'reduxUserId';
const mockedGetState = reduxStore.getState as jest.Mock;

describe('getUidDirectMessage', () => {
	beforeEach(() => {
		mockedGetState.mockReturnValue({ login: { user: { id: REDUX_USER_ID } } });
	});

	afterEach(() => jest.clearAllMocks());

	describe('falsy or empty room', () => {
		it('returns null when room is null', () => {
			expect(getUidDirectMessage(null, 'me')).toBeNull();
		});
	});

	describe('itsMe (self-DM)', () => {
		it('returns the logged user id for an itsMe room', () => {
			expect(getUidDirectMessage({ itsMe: true }, 'me')).toBe('me');
		});

		it('uses redux fallback when itsMe is true and loggedUserId is omitted', () => {
			expect(getUidDirectMessage({ itsMe: true })).toBe(REDUX_USER_ID);
			expect(mockedGetState).toHaveBeenCalled();
		});
	});

	describe('legacy rid-based resolution (no uids)', () => {
		describe('with explicit userId', () => {
			it('resolves the other user by stripping userId from rid', () => {
				expect(getUidDirectMessage({ rid: 'abcdef', t: 'd' }, 'abc')).toBe('def');
				expect(mockedGetState).not.toHaveBeenCalled();
			});
		});

		describe('with redux fallback (single room arg)', () => {
			it('does not enter legacy path when t is not "d"', () => {
				expect(getUidDirectMessage({ rid: 'abcdef', t: 'c' })).toBeUndefined();
				expect(mockedGetState).toHaveBeenCalled();
			});
		});
	});

	describe('uids-based resolution', () => {
		describe('with explicit userId', () => {
			it('returns the other participant uid in a direct message', () => {
				expect(getUidDirectMessage({ uids: ['me', 'other'] }, 'me')).toBe('other');
				expect(mockedGetState).not.toHaveBeenCalled();
			});

			it('returns own uid for a self-DM (only own uid present)', () => {
				expect(getUidDirectMessage({ uids: ['me'] }, 'me')).toBe('me');
			});

			it('returns the only other uid when there are exactly 2 uids and loggedUserId is the second', () => {
				expect(getUidDirectMessage({ uids: ['other', 'me'] }, 'me')).toBe('other');
			});
		});
	});

	describe('group chat', () => {
		describe('with explicit userId', () => {
			it('returns null for a group chat (more than two uids)', () => {
				expect(getUidDirectMessage({ uids: ['me', 'a', 'b'] }, 'me')).toBeNull();
				expect(mockedGetState).not.toHaveBeenCalled();
			});
		});
	});
});
