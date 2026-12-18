import { getAutocompleteTrigger, getWordBeforeCursor } from '../getAutocompleteTrigger';

const cursorAtEnd = (text: string) => ({ start: text.length, end: text.length });
const triggerAtEnd = (text: string, context: { roomType?: string; sharing?: boolean } = {}) =>
	getAutocompleteTrigger(text, cursorAtEnd(text), { roomType: context.roomType ?? 'c', sharing: context.sharing ?? false });

describe('getWordBeforeCursor', () => {
	test('returns the last word when the cursor is at the end', () => {
		expect(getWordBeforeCursor('hello :tro', cursorAtEnd('hello :tro'))).toBe(':tro');
	});

	test('returns the word the cursor is in when editing mid-text', () => {
		expect(getWordBeforeCursor('hi @ali there', { start: 7, end: 7 })).toBe('@ali');
	});

	test('returns an empty word right after a space or a line break', () => {
		expect(getWordBeforeCursor('hello ', cursorAtEnd('hello '))).toBe('');
		expect(getWordBeforeCursor('hello\n', cursorAtEnd('hello\n'))).toBe('');
	});
});

describe('getAutocompleteTrigger', () => {
	test.each([
		['hey @ali', '@'],
		['hey #gen', '#'],
		['hey :tro', ':']
	])('returns the trigger of %s', (text, trigger) => {
		expect(triggerAtEnd(text)).toBe(trigger);
	});

	test('opens canned responses with ! only in omnichannel rooms', () => {
		expect(triggerAtEnd('hey !can', { roomType: 'l' })).toBe('!');
		expect(triggerAtEnd('hey !importnat')).toBeNull();
	});

	test('treats every word of a message starting with / as a slash command', () => {
		expect(triggerAtEnd('/gi')).toBe('/');
		expect(triggerAtEnd('/giphy cats')).toBe('/');
	});

	test('ignores / when the message does not start with it, or while sharing', () => {
		expect(triggerAtEnd('see /r/foo')).toBeNull();
		expect(triggerAtEnd('/gi', { sharing: true })).toBeNull();
	});

	test('prefers the word trigger inside a slash command', () => {
		expect(triggerAtEnd('/invite @ali')).toBe('@');
	});

	test('returns null for ordinary words and once a space follows the trigger word', () => {
		expect(triggerAtEnd('hello tro')).toBeNull();
		expect(triggerAtEnd('hey :tro ')).toBeNull();
	});
});
