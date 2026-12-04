type Vars = Record<string, any>;

const spans = ['s1', 's2', 's3'] as const;

const shownEmoji = (vars: Vars) => {
	const span = vars.hostedSpan;
	if (span === 'none') return 'No emoji yet';
	const where = vars.tvAttached ? '' : 'Off screen, ';
	if (vars.running[span]) return `${where}Animating`;
	if (vars.source[span] === 'none') return `${where}Loading`;
	if (vars.decodePending[span]) return `${where}Still, decoding`;
	return `${where}Still frame`;
};

const replacedEmoji = (vars: Vars) => {
	const kept = spans.filter(span => span !== vars.hostedSpan && vars.listener[span]);
	if (kept.length === 0) return 'None kept';
	return kept.some(span => vars.running[span]) ? 'Old emoji kept, marked running' : 'Old emoji kept by listener';
};

export const title = 'Android animated emoji in a message';

export const state = (vars: Vars) => ({
	'Emoji on screen': shownEmoji(vars),
	'Replaced emoji': replacedEmoji(vars),
	'Cached image': vars.originalCached ? (vars.cachedEntryHasBytes ? 'Still and animated bytes' : 'Still only') : 'Not cached'
});

export const step = (action: string) => {
	switch (action.split('(')[0]) {
		case 'renderBuildsSpan':
			return 'the message renders (new emoji span)';
		case 'segmentsApplied':
			return 'the text view gets the new text';
		case 'taskToggleReappliesSpan':
			return 'a task-list toggle re-sets the text with the same emoji span';
		case 'downloadCompletes':
		case 'downloadCallbacksRun':
			return 'the download finishes';
		case 'decodeFinishes':
			return 'the GIF decode finishes';
		case 'tvDetached':
			return 'the message leaves the window';
		case 'tvAttachedAgain':
			return 'the message comes back';
		case 'frameInvalidates':
			return 'the drawable invalidates itself';
		case 'originalEvicted':
			return 'other images evict its still and bytes';
		case 'spanCollected':
			return null;
		default:
			return action;
	}
};
