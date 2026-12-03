type Vars = Record<string, any>;

const messageState = (vars: Vars, view: 'v1' | 'v2') => {
	if (vars.viewStatus[view] !== 'mounted') return 'Not on screen';
	const key = vars.viewKey[view];
	const cached = Object.values(vars.parsedRoots).includes(key);
	if (vars.readsRoot[view]) return cached ? 'Shows its markdown' : 'Shows markdown no longer cached';
	if (vars.parsesInFlight[key] > 0) return 'Blank, parse running';
	if (vars.notified[view] && cached) return 'Blank, root ready to render';
	return 'Blank with nothing coming';
};

export const title = 'Message parse store';

export const state = (vars: Vars) => ({
	'Message 1': messageState(vars, 'v1'),
	'Message 2': messageState(vars, 'v2')
});

export const step = (action: string) => {
	switch (action) {
		case 'mount':
			return 'the message mounts';
		case 'unmount':
			return 'the message unmounts';
		case 'parseResolves':
		case 'parseRejects':
			return 'a parse finishes';
		case 'reactRendersNotified':
			return 'React re-renders after the store notifies';
		case 'parentRerenders':
			return 'the message re-renders';
		default:
			return action;
	}
};
