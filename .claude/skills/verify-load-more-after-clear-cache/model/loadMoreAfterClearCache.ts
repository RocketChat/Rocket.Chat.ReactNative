type Request = 'r1' | 'r2';
type Writer = Request | 'reset' | 'resync' | 'other';
type ServerAnswer = 'page' | 'emptyNextChunk';
type RequestStage = 'idle' | 'fetching' | 'queued' | 'wrote' | 'skipped' | 'aborted';

let loaderStored = true;
let loaderRemovals = 0;
let writeQueue: Writer[] = [];
let clearCacheTapped = false;
let resetDone = false;
let resyncQueued = false;
let otherQueued = false;

let stage: Record<Request, RequestStage> = { r1: 'idle', r2: 'idle' };
let answer: Record<Request, ServerAnswer> = { r1: 'page', r2: 'page' };
let loaderStoredWhenCalled: Record<Request, boolean> = { r1: true, r2: true };
let loaderStoredAtWrite: Record<Request, boolean> = { r1: true, r2: true };
let wroteAfterLoaderGone: Record<Request, boolean> = { r1: false, r2: false };
let leftLoaderStored: Record<Request, boolean> = { r1: false, r2: false };

const isLoaderGone = (r: Request) => !loaderStored;

const destroyLoader = () => {
	loaderRemovals += 1;
	loaderStored = false;
};

export const historyRequested = (r: Request) => {
	if (stage[r] !== 'idle' || !loaderStored) return;
	stage[r] = 'fetching';
};

export const serverAnswers = (r: Request, page: ServerAnswer) => {
	if (stage[r] !== 'fetching') return;
	answer[r] = page;
	loaderStoredWhenCalled[r] = loaderStored;
	stage[r] = 'queued';
	writeQueue.push(r);
};

export const clearCacheStarts = () => {
	if (clearCacheTapped) return;
	clearCacheTapped = true;
	writeQueue.push('reset');
};

export const otherWriteQueued = () => {
	if (otherQueued) return;
	otherQueued = true;
	writeQueue.push('other');
};

export const roomResyncQueued = () => {
	if (!resetDone || resyncQueued) return;
	resyncQueued = true;
	writeQueue.push('resync');
};

export const unsafeResetDatabase = () => {
	if (writeQueue.length === 0 || writeQueue[0] !== 'reset') return;
	stage = {
		r1: writeQueue.slice(1).includes('r1') ? 'aborted' : stage.r1,
		r2: writeQueue.slice(1).includes('r2') ? 'aborted' : stage.r2
	};
	writeQueue = [];
	loaderStored = false;
	loaderRemovals = 0;
	resetDone = true;
};

export const roomResyncWrites = (recreatesLoader: boolean) => {
	if (writeQueue.length === 0 || writeQueue[0] !== 'resync') return;
	writeQueue.shift();
	if (recreatesLoader && !loaderStored) {
		loaderStored = true;
		loaderRemovals = 0;
	}
};

export const otherWriteRuns = () => {
	if (writeQueue.length === 0 || writeQueue[0] !== 'other') return;
	writeQueue.shift();
	if (loaderStored) {
		destroyLoader();
	}
};

export const updateMessages = (r: Request) => {
	if (writeQueue.length === 0 || writeQueue[0] !== r) return;
	writeQueue.shift();
	loaderStoredAtWrite[r] = loaderStored;
	if (answer[r] === 'emptyNextChunk') {
		if (loaderStored) {
			destroyLoader();
			stage[r] = 'wrote';
		} else {
			stage[r] = 'skipped';
		}
		return;
	}
	if (isLoaderGone(r)) {
		stage[r] = 'skipped';
		return;
	}
	if (!loaderStored) {
		wroteAfterLoaderGone[r] = true;
	}
	destroyLoader();
	leftLoaderStored[r] = loaderStored;
	stage[r] = 'wrote';
};

const requests: Request[] = ['r1', 'r2'];

/** A request handed a loaderItem never writes messages once no load-more row with that id is stored (cleared by Clear cache, or destroyed by another write). */
export const loaderGoneNeverWrites = () => requests.every(r => !wroteAfterLoaderGone[r]);

/** A request whose load-more row is still stored at its write writes its page and destroys the row, and no write destroys a stored row twice. */
export const storedLoaderWrittenOnce = () =>
	loaderRemovals <= 1 &&
	requests.every(r => (stage[r] !== 'skipped' || !loaderStoredAtWrite[r]) && (stage[r] !== 'wrote' || !leftLoaderStored[r]));

/** @terminating */
export const allWritesSettled = () =>
	writeQueue.length === 0 && requests.every(r => stage[r] !== 'fetching' && stage[r] !== 'queued');
