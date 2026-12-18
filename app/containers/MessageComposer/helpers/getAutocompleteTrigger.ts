import { type IInputSelection } from '../interfaces';

export interface IAutocompleteTrigger {
	type: '@' | '#' | ':' | '!' | '/';
	text: string;
}

interface IAutocompleteTriggerContext {
	roomType?: string;
	sharing?: boolean;
}

const getWordBeforeCursor = (text: string, selection: IInputSelection): string => {
	const cursor = Math.max(selection.start, selection.end);
	const words = text.slice(0, cursor).split(/\s+/);
	return words[words.length - 1];
};

export const getAutocompleteTrigger = (
	text: string,
	selection: IInputSelection,
	{ roomType, sharing }: IAutocompleteTriggerContext
): IAutocompleteTrigger | null => {
	const word = getWordBeforeCursor(text, selection);
	if (!word) {
		return null;
	}
	const wordText = word.substring(1);
	if (word.startsWith('#') || word.startsWith('@') || word.startsWith(':')) {
		return { type: word[0] as IAutocompleteTrigger['type'], text: wordText };
	}
	if (word.startsWith('!') && roomType === 'l') {
		return { type: '!', text: wordText };
	}
	if (!sharing && text.startsWith('/')) {
		return { type: '/', text: wordText };
	}
	return null;
};

export const disablesKeyboardCorrections = (
	text: string,
	selection: IInputSelection,
	context: IAutocompleteTriggerContext
): boolean => {
	const trigger = getAutocompleteTrigger(text, selection, context);
	if (trigger?.type !== '/') {
		return trigger !== null;
	}
	const cursor = Math.max(selection.start, selection.end);
	const isTypingCommandName = !/\s/.test(text.slice(0, cursor));
	return isTypingCommandName;
};
