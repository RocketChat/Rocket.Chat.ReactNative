type Vars = Record<string, any>;

const textLabel: Record<string, string> = { empty: "''", blank: "' '", a: "'a'", b: "'b'" };

const screenLabel = (vars: Vars) => {
	const footer = vars.searching ? ' with footer spinner' : '';
	if (!vars.searchEnabled) return `rooms list${footer}`;
	if (vars.searchResults === 'empty') return vars.searching ? 'full-screen spinner' : '"No rooms found"';
	if (vars.searchResults === 'null') return vars.searching ? 'empty list with footer spinner' : 'nothing yet';
	return `search results${footer}`;
};

const searchesLabel = (vars: Vars) => {
	const inFlight = ['s1', 's2', 's3', 's4', 's5', 's6', 's7'].filter(
		slot => vars.phase[slot] === 'local' || vars.phase[slot] === 'remote'
	);
	if (!inFlight.length) return 'no search in flight';
	return inFlight
		.map(
			slot =>
				`search for ${textLabel[vars.slotText[slot]]} awaiting ${vars.phase[slot] === 'local' ? 'searchLocal' : 'searchRemote'}${
					vars.startedBeforeStop[slot] ? ' (started before stop)' : ''
				}`
		)
		.join(', ');
};

export const title = 'Rooms list search';

export const state = (vars: Vars) => ({
	Screen: screenLabel(vars),
	'Search bar': `text ${textLabel[vars.barText]}${
		vars.pendingDebounce !== 'none' ? `, debounce pending for ${textLabel[vars.pendingDebounce]}` : ''
	}`,
	Searches: searchesLabel(vars)
});

const outcomeLabel: Record<string, string> = {
	empty: 'with zero rooms',
	rooms: 'with rooms',
	rejects: 'by rejecting',
	localData: 'with the local results',
	spotlightAddsRooms: 'with spotlight rooms added',
	searchBarCancel: 'you tap Cancel on the search bar',
	closeButton: 'you tap the close button',
	serverChange: 'the server changes'
};

const argumentsOf = (action: string) => (action.match(/"([^"]*)"/g) ?? []).map(argument => argument.slice(1, -1));

export const step = (action: string) => {
	const name = action.split('(')[0];
	const [first, second] = argumentsOf(action);
	switch (name) {
		case 'startSearch':
			return 'you open search';
		case 'typeText':
			return `you type ${textLabel[first]} in the search bar`;
		case 'debounceFires':
			return 'the 500 ms debounce fires';
		case 'searchLocalSettles':
			return `searchLocal settles ${outcomeLabel[second]}`;
		case 'searchRemoteSettles':
			return `searchRemote settles ${outcomeLabel[second]}`;
		case 'nativeBarEmitsEmptyText':
			return "the native search bar sends onChangeText('')";
		case 'stopSearch':
			return `search stops: ${outcomeLabel[first]}`;
		default:
			return null;
	}
};
