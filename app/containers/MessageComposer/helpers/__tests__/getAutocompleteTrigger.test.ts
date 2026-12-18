import { disablesKeyboardCorrections, getAutocompleteTrigger } from '../getAutocompleteTrigger';

const triggerAt = (
	text: string,
	cursor = text.length,
	{ roomType = 'c', sharing = false }: { roomType?: string; sharing?: boolean } = {}
) => getAutocompleteTrigger(text, { start: cursor, end: cursor }, { roomType, sharing });

describe('getAutocompleteTrigger', () => {
	test.each([
		['hey @ali', '@', 'ali'],
		['hey #gen', '#', 'gen'],
		['hey :tro', ':', 'tro'],
		['line one\n:tro', ':', 'tro']
	])('returns the trigger and search text of %j', (text, type, searchText) => {
		expect(triggerAt(text)).toEqual({ type, text: searchText });
	});

	test('reads the word the cursor is in when editing mid-text', () => {
		expect(triggerAt('hi @ali there', 7)).toEqual({ type: '@', text: 'ali' });
	});

	test('opens canned responses with ! only in omnichannel rooms', () => {
		expect(triggerAt('hey !can', undefined, { roomType: 'l' })).toEqual({ type: '!', text: 'can' });
		expect(triggerAt('hey !importnat')).toBeNull();
	});

	test('treats every word of a message starting with / as a slash command', () => {
		expect(triggerAt('/gi')).toEqual({ type: '/', text: 'gi' });
		expect(triggerAt('/giphy cats')).toEqual({ type: '/', text: 'ats' });
	});

	test('ignores / when the message does not start with it, or while sharing', () => {
		expect(triggerAt('see /r/foo')).toBeNull();
		expect(triggerAt('/gi', undefined, { sharing: true })).toBeNull();
	});

	test('prefers the word trigger inside a slash command', () => {
		expect(triggerAt('/invite @ali')).toEqual({ type: '@', text: 'ali' });
	});

	test('returns null for ordinary words and right after a space or a line break', () => {
		expect(triggerAt('hello tro')).toBeNull();
		expect(triggerAt('hey :tro ')).toBeNull();
		expect(triggerAt('hey :tro\n')).toBeNull();
	});
});

describe('disablesKeyboardCorrections', () => {
	const disablesAt = (text: string, cursor = text.length) =>
		disablesKeyboardCorrections(text, { start: cursor, end: cursor }, { roomType: 'c', sharing: false });

	test('disables corrections while typing a word that opens an autocomplete', () => {
		expect(disablesAt('hey :tro')).toBe(true);
		expect(disablesAt('/gi')).toBe(true);
	});

	test('keeps corrections for slash command arguments', () => {
		expect(disablesAt('/me went home')).toBe(false);
		expect(disablesAt('/giphy cats')).toBe(false);
	});

	test('disables corrections for a mention inside slash command arguments', () => {
		expect(disablesAt('/invite @ali')).toBe(true);
	});

	test('keeps corrections for ordinary words', () => {
		expect(disablesAt('hey tro')).toBe(false);
		expect(disablesAt('hey !importnat')).toBe(false);
	});
});
