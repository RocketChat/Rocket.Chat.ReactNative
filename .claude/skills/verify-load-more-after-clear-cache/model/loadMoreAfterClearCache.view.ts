type Vars = Record<string, any>;

const stageLabel: Record<string, string> = {
	idle: 'not started',
	fetching: 'fetching a page from the server',
	queued: 'waiting for its database write',
	wrote: 'wrote its page',
	skipped: 'wrote nothing',
	aborted: 'aborted by the database reset'
};

const requestLabel = (vars: Vars, request: string) =>
	`${stageLabel[vars.stage[request]]}${vars.wroteAfterLoaderGone[request] ? ' (without its load-more row)' : ''}`;

export const title = 'Load more after Clear cache';

export const state = (vars: Vars) => ({
	Database: `${vars.loaderStored ? 'load-more row stored' : 'no load-more row'}${vars.resetDone ? ', after Clear cache' : ''}`,
	'Request 1': requestLabel(vars, 'r1'),
	'Request 2': requestLabel(vars, 'r2')
});

const stepLabels: Record<string, string> = {
	historyRequested: 'you tap the load-more row',
	serverAnswers: 'the server answers the history request',
	clearCacheStarts: 'you tap Clear cache',
	otherWriteQueued: 'a stream message or missed-messages sync arrives',
	roomResyncQueued: 'the room syncs again after Clear cache',
	unsafeResetDatabase: 'Clear cache resets the database',
	roomResyncWrites: 'the room sync writes the newest messages',
	otherWriteRuns: 'the stream or missed-messages write runs',
	updateMessages: 'the history request writes'
};

export const step = (action: string) => stepLabels[action.split('(')[0]] ?? action;
