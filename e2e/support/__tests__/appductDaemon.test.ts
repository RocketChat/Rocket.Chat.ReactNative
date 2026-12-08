import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ownAppductDaemon } from '../appductDaemon';

type ExecFileCallback = (error: Error | null, output: { stdout: string; stderr: string }) => void;

const mockExecFile = jest.fn((_file: string, _args: string[], callback: ExecFileCallback) =>
	callback(null, { stdout: '', stderr: '' })
);

jest.mock('node:child_process', () => ({
	execFile: (file: string, args: string[], callback: ExecFileCallback) => mockExecFile(file, args, callback)
}));

const daemonCommands = () => mockExecFile.mock.calls.map(([file, args]) => [file, ...args]);

const startDaemon = (stateDir: string) => writeFileSync(join(stateDir, 'daemon.pid'), '4242');

const runWorker = async ({ startsDaemon = true } = {}) => {
	let seen = { stateDir: '', environment: '' as string | undefined, config: undefined as unknown };
	await ownAppductDaemon({}, async stateDir => {
		if (startsDaemon) {
			startDaemon(stateDir);
		}
		seen = {
			stateDir,
			environment: process.env.APPDUCT_STATE_DIR,
			config: JSON.parse(readFileSync(join(stateDir, 'config.json'), 'utf8'))
		};
	});
	return seen;
};

const stateDirGivenToWorker = async () => {
	let seen = '';
	await ownAppductDaemon({}, async stateDir => {
		seen = stateDir;
	});
	return seen;
};

beforeEach(() => {
	jest.clearAllMocks();
	delete process.env.APPDUCT_STATE_DIR;
});

describe('ownAppductDaemon', () => {
	it('gives the worker its own state dir whose daemon binds an OS-assigned port', async () => {
		const { stateDir, environment, config } = await runWorker();
		expect(environment).toBe(stateDir);
		expect(config).toEqual({ wssPort: 0 });
	});

	it('stops that daemon and drops its state dir once the worker ends', async () => {
		const { stateDir } = await runWorker();
		expect(daemonCommands()).toEqual([['appduct', 'daemon', 'stop', '--state-dir', stateDir]]);
		expect(existsSync(stateDir)).toBe(false);
		expect(process.env.APPDUCT_STATE_DIR).toBeUndefined();
	});

	it('stops nothing when the worker never started a daemon', async () => {
		const { stateDir } = await runWorker({ startsDaemon: false });
		expect(mockExecFile).not.toHaveBeenCalled();
		expect(existsSync(stateDir)).toBe(false);
	});

	it('gives two workers different state dirs', async () => {
		const first = await runWorker();
		const second = await runWorker();
		expect(first.stateDir).not.toBe(second.stateDir);
	});

	it('keeps a state dir set from outside and leaves its daemon running', async () => {
		const sharedStateDir = '/shared/appduct';
		process.env.APPDUCT_STATE_DIR = sharedStateDir;
		expect(await stateDirGivenToWorker()).toBe(sharedStateDir);
		expect(mockExecFile).not.toHaveBeenCalled();
		expect(process.env.APPDUCT_STATE_DIR).toBe(sharedStateDir);
	});
});
