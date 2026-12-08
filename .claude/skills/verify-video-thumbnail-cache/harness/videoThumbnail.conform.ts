import { spawnSync } from 'child_process';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

jest.mock('expo-file-system/legacy', () => ({
	getInfoAsync: jest.fn(),
	moveAsync: jest.fn()
}));

jest.mock('expo-video-thumbnails', () => ({
	getThumbnailAsync: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => jest.fn());

const EVERYSTATE = 'everystate@0.4.6';
const MODEL_FOLDER = path.join(__dirname, '..', 'model');
const traceFolder = process.env.VIDEO_THUMBNAIL_TRACE_DIR ?? mkdtempSync(path.join(tmpdir(), 'video-thumbnail-conform-'));

type TVideoKind = 'absent' | 'partial' | 'encrypted' | 'complete';
type TObservation = { action?: string; params?: Record<string, unknown>; state: Record<string, unknown> };
type TDeferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };
type TPendingRead = { filePath: string; step: string; read: TDeferred<object> };

const deferred = <T>(): TDeferred<T> => {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((onResolve, onReject) => {
		resolve = onResolve;
		reject = onReject;
	});
	return { promise, resolve, reject };
};

const flush = () => new Promise(resolve => setImmediate(resolve));

const runConform = (model: string, name: string, observations: TObservation[], config?: string) => {
	const tracePath = path.join(traceFolder, `${name}.jsonl`);
	writeFileSync(tracePath, `${observations.map(observation => JSON.stringify(observation)).join('\n')}\n`);
	const configArguments = config ? ['-config', config] : [];
	const run = spawnSync(
		'pnpm',
		[
			'-s',
			'dlx',
			EVERYSTATE,
			'conform',
			'-json',
			...configArguments,
			'-trace',
			tracePath,
			path.join(MODEL_FOLDER, `${model}.tla`)
		],
		{ encoding: 'utf8' }
	);
	return { status: run.status, output: `${tracePath}\n${run.stdout}${run.stderr}` };
};

const videoPath = (video: string) => `file:///documents/server/${video}/video.mp4`;
const thumbnailPath = (video: string) => `${videoPath(video)}.thumbnail.jpg`;

const createMockedNativeCalls = (videos: string[], onVideoRead: (video: string) => string) => {
	const fileSystem = require('expo-file-system/legacy');
	const { getThumbnailAsync } = require('expo-video-thumbnails');
	const reads: TPendingRead[] = [];
	const extractions = new Map<string, TDeferred<{ uri: string }>>();
	const moves = new Map<string, TDeferred<void>>();
	const videoOf = (filePath: string) => videos.find(video => filePath === videoPath(video) || filePath === thumbnailPath(video));

	fileSystem.getInfoAsync.mockImplementation((filePath: string) => {
		const video = videoOf(filePath) as string;
		const read = deferred<object>();
		reads.push({ filePath, step: filePath === thumbnailPath(video) ? 'DiskCheckSettles' : onVideoRead(video), read });
		return read.promise;
	});
	getThumbnailAsync.mockImplementation((filePath: string) => {
		const extraction = deferred<{ uri: string }>();
		extractions.set(videoOf(filePath) as string, extraction);
		return extraction.promise;
	});
	fileSystem.moveAsync.mockImplementation(({ to }: { to: string }) => {
		const move = deferred<void>();
		moves.set(videoOf(to) as string, move);
		return move.promise;
	});

	const unansweredReads = () => reads.map(pending => `${pending.step} on ${pending.filePath}`).join(', ') || 'none';

	const missingCall = (call: string) =>
		new Error(`The code made no ${call} call where the model expects one. Unanswered getInfoAsync calls: ${unansweredReads()}`);

	const takeRead = (filePath: string) => {
		const index = reads.findIndex(pending => pending.filePath === filePath);
		if (index === -1) {
			throw missingCall(`getInfoAsync(${filePath})`);
		}
		return reads.splice(index, 1)[0];
	};

	const takePending = <T>(pending: Map<string, T>, video: string, call: string) => {
		const found = pending.get(video);
		if (!found) {
			throw missingCall(`${call} for ${video}`);
		}
		pending.delete(video);
		return found;
	};

	return {
		reads,
		takeRead,
		takeExtraction: (video: string) => takePending(extractions, video, 'getThumbnailAsync'),
		takeMove: (video: string) => takePending(moves, video, 'moveAsync'),
		getThumbnailAsync
	};
};

const createRequestsRun = (videoKind: TVideoKind) => {
	const videoThumbnail = require('~/lib/methods/videoThumbnail');
	const world = { videoKind, videoMtime: 0, thumbnailOnDisk: false, cacheGeneration: 0, calls: 0, subscribersSeeReady: false };
	const observations: TObservation[] = [{ state: { ...world } }];
	const detectedSteps: string[] = [];
	let tasksAwaitingStart = 0;

	const native = createMockedNativeCalls(['message'], () => {
		if (tasksAwaitingStart > 0) {
			tasksAwaitingStart -= 1;
			detectedSteps.push('TaskStarts');
			return 'VersionReadSettles';
		}
		return 'VersionCheckSettles';
	});

	videoThumbnail.subscribeToVideoThumbnails(() => {
		world.subscribersSeeReady = videoThumbnail.getCachedVideoThumbnail(videoPath('message')) !== null;
	});

	const record = (action: string, params?: Record<string, unknown>) => {
		observations.push({ action, params, state: { ...world } });
		detectedSteps.splice(0).forEach(step => observations.push({ action: step, state: { ...world } }));
	};

	const videoInfo = () =>
		world.videoKind === 'absent'
			? { exists: false }
			: { exists: true, size: world.videoKind === 'partial' ? 100 : 1000, modificationTime: world.videoMtime };

	const writeVideo = (action: string, kind: TVideoKind) => {
		world.videoKind = kind;
		world.videoMtime += 1;
		record(action);
	};

	return {
		observations,
		getThumbnailAsync: native.getThumbnailAsync,
		unansweredReads: () => native.reads.map(pending => pending.filePath),
		load: () => {
			world.calls += 1;
			videoThumbnail.loadVideoThumbnail(videoPath('message'));
			record('ThumbnailEffectRuns');
		},
		settleRead: async (filePath: string, outcome: 'reads' | 'rejects') => {
			const { step, read } = native.takeRead(filePath);
			if (outcome === 'rejects') {
				read.reject(new Error('getInfoAsync failed'));
			} else if (filePath === thumbnailPath('message')) {
				tasksAwaitingStart += world.thumbnailOnDisk ? 0 : 1;
				read.resolve({ exists: world.thumbnailOnDisk });
			} else {
				read.resolve(videoInfo());
			}
			await flush();
			record(step, { reads: outcome === 'reads' });
		},
		finishExtraction: async (saved: boolean) => {
			const extraction = native.takeExtraction('message') as TDeferred<{ uri: string }>;
			if (!saved) {
				extraction.reject(new Error('getThumbnailAsync failed'));
				await flush();
				record('ExtractionFinishes', { saved: false });
				return;
			}
			extraction.resolve({ uri: 'file:///cache/frame.jpg' });
			await flush();
			world.thumbnailOnDisk = true;
			(native.takeMove('message') as TDeferred<void>).resolve();
			record('ExtractionFinishes', { saved: true });
			await flush();
			record('SavedSettles');
		},
		downloadStarts: () => writeVideo('DownloadStarts', 'partial'),
		downloadFinishes: (kind: 'encrypted' | 'complete') => writeVideo('DownloadFinishes', kind),
		fileDecrypted: () => writeVideo('FileDecrypted', 'complete'),
		clearCache: () => {
			world.videoKind = 'absent';
			world.thumbnailOnDisk = false;
			world.cacheGeneration += 1;
			videoThumbnail.resetVideoThumbnails();
			record('MediaCacheCleared');
		}
	};
};

const createQueueRun = (onScreen: Record<string, boolean>) => {
	const videoThumbnail = require('~/lib/methods/videoThumbnail');
	const tasks = Object.keys(onScreen);
	const stage: Record<string, string> = Object.fromEntries(tasks.map(task => [task, 'idle']));
	const observations: TObservation[] = [{ state: { stage: { ...stage }, onScreen: { ...onScreen } } }];
	const native = createMockedNativeCalls(tasks, task => {
		if (stage[task] === 'waiting') {
			stage[task] = 'running';
		}
		return 'VersionReadSettles';
	});

	const record = (action: string, task: string) =>
		observations.push({ action, params: { t: task }, state: { stage: { ...stage }, onScreen: { ...onScreen } } });

	const settle = async (task: string, rejects: boolean) => {
		stage[task] = rejects ? 'taskRejected' : 'taskResolved';
		await flush();
		record('TaskSettles', task);
	};

	return {
		observations,
		unansweredReads: () => native.reads.map(pending => pending.filePath),
		request: async (task: string) => {
			videoThumbnail.loadVideoThumbnail(videoPath(task), () => onScreen[task]);
			stage[task] = 'waiting';
			native.takeRead(thumbnailPath(task)).read.resolve({ exists: false });
			await flush();
			record('RunOnScreenFirst', task);
		},
		scroll: (task: string) => {
			onScreen[task] = !onScreen[task];
			record('MessageScrollsOnOrOffScreen', task);
		},
		extract: async (task: string) => {
			native.takeRead(videoPath(task)).read.resolve({ exists: true, size: 1000, modificationTime: 0 });
			await flush();
			(native.takeExtraction(task) as TDeferred<{ uri: string }>).resolve({ uri: `file:///cache/${task}.jpg` });
			await flush();
			stage[task] = 'taskResolved';
			(native.takeMove(task) as TDeferred<void>).resolve();
			await flush();
			record('TaskSettles', task);
		},
		failDecode: async (task: string) => {
			native.takeRead(videoPath(task)).read.resolve({ exists: true, size: 1000, modificationTime: 0 });
			await flush();
			(native.takeExtraction(task) as TDeferred<{ uri: string }>).reject(new Error('getThumbnailAsync failed'));
			await settle(task, false);
		},
		failVersionRead: async (task: string) => {
			native.takeRead(videoPath(task)).read.reject(new Error('getInfoAsync failed'));
			await settle(task, true);
		}
	};
};

describe('videoThumbnail conforms to the verify-video-thumbnail-cache models', () => {
	beforeEach(() => {
		jest.resetModules();
	});

	it('extracts once for two mounts of a complete video', async () => {
		const run = createRequestsRun('complete');
		const thumbnail = thumbnailPath('message');

		run.load();
		run.load();
		await run.settleRead(thumbnail, 'reads');
		await run.settleRead(videoPath('message'), 'reads');
		await run.finishExtraction(true);

		expect(run.getThumbnailAsync).toHaveBeenCalledTimes(1);
		expect(run.unansweredReads()).toEqual([]);
		const { status, output } = runConform('VideoThumbnailRequests', 'happy-path', run.observations);
		expect({ status, output }).toEqual({ status: 0, output: expect.any(String) });
	});

	it('retries a thumbnail that failed on a partial download once the download completes', async () => {
		const run = createRequestsRun('partial');
		const thumbnail = thumbnailPath('message');
		const video = videoPath('message');

		run.load();
		await run.settleRead(thumbnail, 'reads');
		await run.settleRead(video, 'reads');
		await run.finishExtraction(false);
		run.downloadFinishes('complete');
		run.load();
		await run.settleRead(video, 'reads');
		await run.settleRead(thumbnail, 'reads');
		await run.settleRead(video, 'reads');
		await run.finishExtraction(true);

		expect(run.getThumbnailAsync).toHaveBeenCalledTimes(2);
		expect(run.unansweredReads()).toEqual([]);
		const { status, output } = runConform('VideoThumbnailRequests', 'retry', run.observations);
		expect({ status, output }).toEqual({ status: 0, output: expect.any(String) });
	});

	it('settles a failed disk check and does not retry the same file version', async () => {
		const run = createRequestsRun('encrypted');
		const thumbnail = thumbnailPath('message');
		const video = videoPath('message');

		run.load();
		await run.settleRead(thumbnail, 'rejects');
		run.load();
		await run.settleRead(video, 'reads');
		await run.settleRead(thumbnail, 'reads');
		await run.settleRead(video, 'reads');
		await run.finishExtraction(false);
		run.load();
		await run.settleRead(video, 'reads');

		expect(run.getThumbnailAsync).toHaveBeenCalledTimes(1);
		expect(run.unansweredReads()).toEqual([]);
		const { status, output } = runConform('VideoThumbnailRequests', 'failure', run.observations);
		expect({ status, output }).toEqual({ status: 0, output: expect.any(String) });
	});

	it('replays the known finding: a request started before Clear cache still calls getThumbnailAsync', async () => {
		const run = createRequestsRun('complete');

		run.load();
		await run.settleRead(thumbnailPath('message'), 'reads');
		run.clearCache();
		await run.settleRead(videoPath('message'), 'reads');

		expect(run.getThumbnailAsync).toHaveBeenCalledWith(videoPath('message'), expect.anything());
		const findingConfig = path.join(traceFolder, 'oldGenerationNeverExtracts.cfg');
		writeFileSync(findingConfig, 'CONSTANTS Code2024 = FALSE\nINIT Init\nNEXT Next\nINVARIANTS oldGenerationNeverExtracts\n');
		expect(run.unansweredReads()).toEqual([]);
		const { status, output } = runConform('VideoThumbnailRequests', 'old-generation-extracts', run.observations, findingConfig);
		expect({ status, output }).toEqual({ status: 12, output: expect.stringContaining('oldGenerationNeverExtracts') });
	});

	it('takes the on-screen request first and keeps the queue moving past failures', async () => {
		const run = createQueueRun({ t1: false, t2: false, t3: false });

		await run.request('t1');
		await run.request('t2');
		await run.request('t3');
		run.scroll('t2');
		await run.extract('t1');
		await run.failVersionRead('t2');
		await run.failDecode('t3');

		expect(run.unansweredReads()).toEqual([]);
		const { status, output } = runConform('VideoThumbnailQueue', 'queue', run.observations);
		expect({ status, output }).toEqual({ status: 0, output: expect.any(String) });
	});
});
