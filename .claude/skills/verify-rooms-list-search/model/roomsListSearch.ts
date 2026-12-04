type Text = 'empty' | 'blank' | 'a' | 'b';
type Query = '' | 'a' | 'b';
type Slot = 's1' | 's2' | 's3' | 's4' | 's5' | 's6' | 's7';
type Phase = 'idle' | 'local' | 'remote' | 'settled';
type Results = 'null' | 'empty' | 'rooms';
type LocalOutcome = 'empty' | 'rooms' | 'rejects';
type RemoteOutcome = 'localData' | 'spotlightAddsRooms';
type StopCaller = 'searchBarCancel' | 'closeButton' | 'serverChange';
type Screen =
	| 'roomsList'
	| 'roomsListWithFooterSpinner'
	| 'fullScreenSpinner'
	| 'noRoomsFound'
	| 'results'
	| 'resultsWithFooterSpinner'
	| 'emptyListWithFooterSpinner'
	| 'nothing';

const CODE: string = 'current';
const MAX_SEARCH_CALLS = 3;
const MAX_STOPS = 2;
const SEARCH_LOCAL_CAN_REJECT: boolean = true;
const NATIVE_BAR_EMITS_EMPTY_TEXT: boolean = true;
const SLOTS: Slot[] = ['s1', 's2', 's3', 's4', 's5', 's6', 's7'];

let searchEnabled = false;
let searching = false;
let searchResults: Results = CODE === 'develop' ? 'empty' : 'null';
let searchId = 0;
let pendingDebounce: Text | 'none' = 'none';
let barText: Text = 'empty';
let debounceSeesOpenSearch = false;
let emptyChangeTextQueued = false;
let pendingFromNativeBar = false;

let searchCalls = 0;
let stops = 0;
let firedSearches = 0;
let phase: Record<Slot, Phase> = { s1: 'idle', s2: 'idle', s3: 'idle', s4: 'idle', s5: 'idle', s6: 'idle', s7: 'idle' };
let slotSearchId: Record<Slot, number> = { s1: 0, s2: 0, s3: 0, s4: 0, s5: 0, s6: 0, s7: 0 };
let slotText: Record<Slot, Text> = { s1: 'empty', s2: 'empty', s3: 'empty', s4: 'empty', s5: 'empty', s6: 'empty', s7: 'empty' };
let localData: Record<Slot, Results> = { s1: 'null', s2: 'null', s3: 'null', s4: 'null', s5: 'null', s6: 'null', s7: 'null' };

let latestSearch: Slot | 'none' = 'none';
let startedBeforeStop: Record<Slot, boolean> = {
	s1: false,
	s2: false,
	s3: false,
	s4: false,
	s5: false,
	s6: false,
	s7: false
};
let resultsFrom: Slot | 'none' = 'none';
let debounceArmedBeforeStop = false;
let landedAfterStop = false;
let olderOverwroteNewer = false;
let openSearchSuperseded = false;

const query = (text: Text): Query => (text === 'a' ? 'a' : text === 'b' ? 'b' : '');

const isStale = (slot: Slot) => slotSearchId[slot] !== searchId;

const settle = (slot: Slot) => {
	phase[slot] = 'settled';
	slotSearchId[slot] = 0;
	localData[slot] = 'null';
};

const inFlight = (slot: Slot) => phase[slot] === 'local' || phase[slot] === 'remote';

const noteDispatchFrom = (slot: Slot) => {
	landedAfterStop = landedAfterStop || startedBeforeStop[slot];
};

const noteResultsFrom = (slot: Slot) => {
	noteDispatchFrom(slot);
	olderOverwroteNewer = olderOverwroteNewer || (!startedBeforeStop[slot] && latestSearch !== slot);
	resultsFrom = slot;
};

const dispatchStartSearch = () => {
	searchEnabled = true;
	if (CODE === 'develop') {
		searching = true;
	}
};

const dispatchSetSearching = (slot: Slot, value: boolean) => {
	noteDispatchFrom(slot);
	searching = value;
};

const dispatchSearchLocal = (slot: Slot, payload: Results) => {
	noteResultsFrom(slot);
	searchResults = payload;
};

const dispatchSearchSuccess = (slot: Slot, payload: Results) => {
	noteResultsFrom(slot);
	searching = false;
	searchResults = payload;
};

const dispatchSearchFailure = (slot: Slot) => {
	noteDispatchFrom(slot);
	searching = false;
	if (CODE !== 'develop' && searchResults === 'null') {
		noteResultsFrom(slot);
		searchResults = 'empty';
	}
};

const dispatchStopSearch = () => {
	searchEnabled = false;
	searching = false;
	searchResults = CODE === 'develop' ? 'empty' : 'null';
	resultsFrom = 'none';
};

const runSearch = (text: Text) => {
	searchId += 1;
	const slot = SLOTS[firedSearches];
	firedSearches += 1;
	phase[slot] = 'local';
	slotSearchId[slot] = searchId;
	slotText[slot] = text;
	latestSearch = slot;
	if (CODE === 'develop') {
		dispatchSetSearching(slot, true);
	} else {
		dispatchSetSearching(slot, query(text) !== '');
	}
};

const search = (text: Text) => {
	debounceArmedBeforeStop = false;
	pendingFromNativeBar = false;
	pendingDebounce = text;
	searchCalls += 1;
};

export const startSearch = () => {
	if (searchEnabled || emptyChangeTextQueued || searchCalls >= MAX_SEARCH_CALLS) return;
	barText = 'empty';
	dispatchStartSearch();
	if (CODE === 'develop') {
		search('empty');
	} else {
		pendingDebounce = 'none';
		searchCalls += 1;
		runSearch('empty');
	}
};

export const typeText = (text: Text) => {
	if (!searchEnabled || emptyChangeTextQueued || text === barText || searchCalls >= MAX_SEARCH_CALLS) return;
	barText = text;
	search(text);
};

export const nativeBarEmitsEmptyText = () => {
	if (!emptyChangeTextQueued) return;
	emptyChangeTextQueued = false;
	debounceArmedBeforeStop = false;
	pendingDebounce = 'empty';
	pendingFromNativeBar = true;
};

export const rerender = () => {
	if (!debounceSeesOpenSearch) return;
	debounceSeesOpenSearch = false;
};

export const debounceFires = () => {
	if (pendingDebounce === 'none') return;
	const text = pendingDebounce;
	pendingDebounce = 'none';
	if (!searchEnabled && !debounceSeesOpenSearch) return;
	landedAfterStop = landedAfterStop || debounceArmedBeforeStop;
	openSearchSuperseded = openSearchSuperseded || (pendingFromNativeBar && searchEnabled);
	pendingFromNativeBar = false;
	runSearch(text);
};

export const searchLocalSettles = (slot: Slot, outcome: LocalOutcome) => {
	if (phase[slot] !== 'local') return;
	if (outcome === 'rejects') {
		if (!SEARCH_LOCAL_CAN_REJECT) return;
		const stale = isStale(slot);
		settle(slot);
		if (stale) return;
		dispatchSearchFailure(slot);
		return;
	}
	localData[slot] = outcome;
	if (isStale(slot)) {
		settle(slot);
		return;
	}
	dispatchSearchLocal(slot, outcome);
	if (query(slotText[slot]) === '') {
		settle(slot);
		dispatchSearchSuccess(slot, outcome);
		return;
	}
	phase[slot] = 'remote';
};

export const searchRemoteSettles = (slot: Slot, outcome: RemoteOutcome) => {
	if (phase[slot] !== 'remote') return;
	const payload = outcome === 'spotlightAddsRooms' ? 'rooms' : localData[slot];
	const stale = isStale(slot);
	settle(slot);
	if (stale) return;
	dispatchSearchSuccess(slot, payload);
};

export const stopSearch = (caller: StopCaller) => {
	if (stops >= MAX_STOPS) return;
	if (caller !== 'serverChange' && !searchEnabled) return;
	stops += 1;
	barText = 'empty';
	startedBeforeStop = {
		s1: startedBeforeStop.s1 || inFlight('s1'),
		s2: startedBeforeStop.s2 || inFlight('s2'),
		s3: startedBeforeStop.s3 || inFlight('s3'),
		s4: startedBeforeStop.s4 || inFlight('s4'),
		s5: startedBeforeStop.s5 || inFlight('s5'),
		s6: startedBeforeStop.s6 || inFlight('s6'),
		s7: startedBeforeStop.s7 || inFlight('s7')
	};
	debounceArmedBeforeStop = pendingDebounce !== 'none';
	latestSearch = 'none';
	debounceSeesOpenSearch = caller === 'serverChange' && searchEnabled;
	emptyChangeTextQueued = NATIVE_BAR_EMITS_EMPTY_TEXT;
	dispatchStopSearch();
	if (CODE !== 'develop') {
		searchId += 1;
		pendingDebounce = 'none';
		pendingFromNativeBar = false;
	}
};

const screen = (): Screen => {
	if (searchEnabled && searchResults === 'empty') {
		return searching ? 'fullScreenSpinner' : 'noRoomsFound';
	}
	if (searchEnabled && searchResults === 'null') {
		return searching ? 'emptyListWithFooterSpinner' : 'nothing';
	}
	if (searchEnabled) {
		return searching ? 'resultsWithFooterSpinner' : 'results';
	}
	return searching ? 'roomsListWithFooterSpinner' : 'roomsList';
};

const latestSearchInFlightForTypedText = () =>
	latestSearch !== 'none' && inFlight(latestSearch) && query(slotText[latestSearch]) !== '';

const shownResultsResolvedThisOpen = () => resultsFrom !== 'none' && !startedBeforeStop[resultsFrom];

/** Opening search never shows a loading indicator while the text is empty: `searching` is true only while the latest search, for non-empty trimmed text, is in flight. */
export const loadingOnlyWhileTypedSearchInFlight = () => !searching || latestSearchInFlightForTypedText();

/** "No rooms found" is shown only after a search started since search was opened has resolved with zero results, or failed before any results were shown; never as a placeholder. */
export const noRoomsFoundOnlyAfterEmptyResult = () =>
	screen() !== 'noRoomsFound' || (shownResultsResolvedThisOpen() && searchResults === 'empty');

/** "No rooms found" is shown only when the zero results came from a search for the text now in the search bar. */
export const noRoomsFoundMatchesCurrentText = () =>
	screen() !== 'noRoomsFound' ||
	(shownResultsResolvedThisOpen() && searchResults === 'empty' && query(slotText[resultsFrom as Slot]) === query(barText));

/** After search stops (cancel, close or server change), no search that was in flight or waiting on the debounce lands its results or its searching flag in state. */
export const nothingLandsAfterStop = () => !landedAfterStop;

/** Results shown always come from the latest started search: an older, slower search never overwrites a newer one. */
export const resultsFromLatestSearch = () => !olderOverwroteNewer;

/** An open search shows a blank list (results not loaded yet) only while a search is in flight or waiting on the debounce: a failed or dropped search never leaves it blank. */
export const blankOnlyWhileSearchPending = () =>
	screen() !== 'nothing' || pendingDebounce !== 'none' || SLOTS.some(slot => inFlight(slot));

/** Opening search runs one '' search: an onChangeText('') the native bar sent while search was off never fires after the open and replaces it. */
export const openRunsOneEmptySearch = () => !openSearchSuperseded;

/** @terminating */
export const idle = () => pendingDebounce === 'none' && SLOTS.every(slot => !inFlight(slot));
