import { getWordBeforeCursor, isTypingAutocompleteTrigger } from '../getWordBeforeCursor';

const cursorAt = (position: number) => ({ start: position, end: position });

describe('getWordBeforeCursor', () => {
	test('returns the last word when the cursor is at the end', () => {
		expect(getWordBeforeCursor('hello :tro', cursorAt(10))).toBe(':tro');
	});

	test('returns the word the cursor is in when editing mid-text', () => {
		expect(getWordBeforeCursor('hi @ali there', cursorAt(7))).toBe('@ali');
	});

	test('returns an empty word right after a space or a line break', () => {
		expect(getWordBeforeCursor('hello ', cursorAt(6))).toBe('');
		expect(getWordBeforeCursor('hello\n', cursorAt(6))).toBe('');
	});
});

describe('isTypingAutocompleteTrigger', () => {
	test.each(['@ali', '#gen', ':tro', '!can', '/gi'])('is true while typing %s', word => {
		expect(isTypingAutocompleteTrigger(`hey ${word}`, cursorAt(word.length + 4))).toBe(true);
	});

	test('is true for any word of a slash command', () => {
		expect(isTypingAutocompleteTrigger('/giphy cats', cursorAt(11))).toBe(true);
	});

	test('is false for ordinary words', () => {
		expect(isTypingAutocompleteTrigger('hello tro', cursorAt(9))).toBe(false);
	});

	test('is false once a space follows the trigger word', () => {
		expect(isTypingAutocompleteTrigger('hey :tro ', cursorAt(9))).toBe(false);
	});
});
