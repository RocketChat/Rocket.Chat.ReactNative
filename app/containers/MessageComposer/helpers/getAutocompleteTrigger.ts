import { type IInputSelection } from '../interfaces';

export type TAutocompleteTrigger = '@' | '#' | ':' | '!' | '/';

interface IAutocompleteTriggerContext {
	roomType?: string;
	sharing?: boolean;
}

export const getWordBeforeCursor = (text: string, selection: IInputSelection): string => {
	const cursor = Math.max(selection.start, selection.end);
	const words = text.slice(0, cursor).split(/\s+/);
	return words[words.length - 1];
};

export const getAutocompleteTrigger = (
	text: string,
	selection: IInputSelection,
	{ roomType, sharing }: IAutocompleteTriggerContext
): TAutocompleteTrigger | null => {
	const word = getWordBeforeCursor(text, selection);
	if (!word) {
		return null;
	}
	if (word.startsWith('#') || word.startsWith('@') || word.startsWith(':')) {
		return word[0] as TAutocompleteTrigger;
	}
	if (word.startsWith('!') && roomType === 'l') {
		return '!';
	}
	if (!sharing && text.startsWith('/')) {
		return '/';
	}
	return null;
};
