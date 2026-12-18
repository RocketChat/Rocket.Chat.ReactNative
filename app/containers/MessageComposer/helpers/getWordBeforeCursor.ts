import { type IInputSelection } from '../interfaces';

export const getWordBeforeCursor = (text: string, selection: IInputSelection): string => {
	const cursor = Math.max(selection.start, selection.end);
	const textBeforeCursor = cursor < text.length ? text.substr(0, cursor) : text;
	const words = textBeforeCursor.split(/[\s\n]+/);
	return words[words.length - 1];
};

export const isTypingAutocompleteTrigger = (text: string, selection: IInputSelection): boolean =>
	/^[#@:!/]/.test(getWordBeforeCursor(text, selection)) || text.startsWith('/');
