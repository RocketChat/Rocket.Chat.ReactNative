import { getSenderName } from '../getSenderName';
import { store as reduxStore } from '~/lib/store/auxStore';

jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: jest.fn() }
}));

const mockedGetState = (reduxStore as unknown as { getState: jest.Mock }).getState;

const setUseRealName = (value: boolean) => mockedGetState.mockReturnValue({ settings: { UI_Use_Real_Name: value } });

describe('getSenderName', () => {
	it('returns the real name when the setting is on', () => {
		setUseRealName(true);
		expect(getSenderName({ username: 'jdoe', name: 'John Doe' })).toBe('John Doe');
	});

	it('falls back to the username when the setting is on but the sender has no name', () => {
		setUseRealName(true);
		expect(getSenderName({ username: 'guest-12' })).toBe('guest-12');
		expect(getSenderName({ username: 'guest-12', name: '' })).toBe('guest-12');
	});

	it('returns the username when the setting is off', () => {
		setUseRealName(false);
		expect(getSenderName({ username: 'jdoe', name: 'John Doe' })).toBe('jdoe');
	});
});
