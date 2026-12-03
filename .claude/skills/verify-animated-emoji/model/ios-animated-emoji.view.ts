type Vars = Record<string, any>;

const emojiState = (vars: Vars, host: 'top' | 'quote') => {
	const live = vars.liveLoops[host] > 0;
	if (!vars.rowInWindow) return live ? 'Off screen, still decoding' : 'Off screen, stopped';
	if (!vars.loaded[host]) return 'Loading';
	if (live) return 'Animating';
	return vars.needsDisplay[host] ? 'Still, redraw coming' : 'Frozen on one frame';
};

export const title = 'iOS animated emoji in a message';

export const state = (vars: Vars) => ({
	'Emoji in text': emojiState(vars, 'top'),
	'Emoji in quote': emojiState(vars, 'quote')
});

export const step = (action: string) => {
	switch (action.split('(')[0]) {
		case 'imageLoads':
			return 'the emoji image loads';
		case 'draw':
			return 'the text view redraws';
		case 'liveLoopFrame':
			return 'the next GIF frame arrives';
		case 'staleLoopFrame':
			return null;
		case 'rowLeavesWindow':
			return 'the message leaves the window';
		case 'rowEntersWindow':
			return 'the message comes back';
		case 'recycle':
			return 'the row is reused for another message';
		case 'messageEdited':
			return 'the message is edited';
		default:
			return action;
	}
};
