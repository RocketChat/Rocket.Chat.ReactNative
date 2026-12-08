import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const runCommand = promisify(execFile);

const OS_ASSIGNED_PORT = 0;

const createStateDir = async () => {
	const stateDir = await mkdtemp(join(tmpdir(), 'rocketchat-e2e-appduct-'));
	await writeFile(join(stateDir, 'config.json'), JSON.stringify({ wssPort: OS_ASSIGNED_PORT }));
	return stateDir;
};

const stopDaemonIfStarted = async (stateDir: string) => {
	if (existsSync(join(stateDir, 'daemon.pid'))) {
		await runCommand('appduct', ['daemon', 'stop', '--state-dir', stateDir]);
	}
};

export const ownAppductDaemon = async ({}, provide: (stateDir: string) => Promise<void>) => {
	const sharedStateDir = process.env.APPDUCT_STATE_DIR;
	if (sharedStateDir) {
		await provide(sharedStateDir);
		return;
	}
	const stateDir = await createStateDir();
	process.env.APPDUCT_STATE_DIR = stateDir;
	try {
		await provide(stateDir);
	} finally {
		delete process.env.APPDUCT_STATE_DIR;
		await stopDaemonIfStarted(stateDir).finally(() => rm(stateDir, { recursive: true, force: true }));
	}
};
