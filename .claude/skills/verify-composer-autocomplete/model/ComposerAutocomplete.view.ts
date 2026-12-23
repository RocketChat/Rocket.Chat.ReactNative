type Event = { kind: string; text: string; cursor: number };
type Vars = {
	nativeText: string;
	nativeCursor: number;
	events: Record<string, Event>;
	debounce: string;
	list: string;
	keyboardOff: boolean;
};

export const title = 'Composer autocomplete: the suggestion list, keyboard corrections and the 500 ms debounce';

const isTriggerWord = (v: Vars) =>
	((v.nativeText === ':tro' || v.nativeText === ':trop') && v.nativeCursor > 0) ||
	(v.nativeText === ':tropical_fish: :' && v.nativeCursor === 17);

const textLabel = (v: Vars) => {
	if (v.nativeText === '') return 'empty composer';
	return isTriggerWord(v) ? 'cursor on a :word' : 'other text';
};

const debouncePending = (v: Vars) =>
	v.debounce !== 'idle' || Object.values(v.events ?? {}).some(event => event.kind === 'change');

export const state = (v: Vars) => [
	v.list === 'open' ? 'Suggestions shown' : 'Suggestions hidden',
	`${textLabel(v)}${debouncePending(v) ? ', last letter waiting 500 ms' : ''}${v.keyboardOff ? ', corrections off' : ''}`
];

export const group = (v: Vars) => (v.list === 'open' ? 'shown' : 'hidden');
export const colors = { shown: 'orange', hidden: 'blue' };

export const step = (action: string, from: Vars, to: Vars) => {
	const name = action.split('(')[0];
	switch (name) {
		case 'Type':
			if (to.nativeText === '') return 'you delete everything';
			return to.nativeText.endsWith(' ') ? 'you type a space' : 'you type a letter';
		case 'MoveCursor':
			return 'you move the cursor';
		case 'DebounceFires':
			return 'the 500 ms debounce runs';
		case 'PickSuggestion':
			return 'you pick a suggestion';
		case 'StopFrameRuns':
			return 'the next frame closes the list';
		case 'Send':
			return 'you tap Send';
		case 'DeliverChange':
			return 'the keyboard reports the text';
		case 'DeliverSelection':
			return 'the keyboard reports the cursor';
		case 'SelectionTimerFires':
			return 'the 50 ms timer moves the cursor';
		default:
			return null;
	}
};
