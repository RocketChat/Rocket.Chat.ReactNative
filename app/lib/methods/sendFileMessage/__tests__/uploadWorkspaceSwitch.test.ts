import {
	resetUploadLifecycle,
	mockRows,
	mockSends,
	mockWritesToDeletedRows,
	mockWorkspace,
	mockSeed,
	type UploadRow,
	rid,
	server,
	user,
	file,
	videoFile,
	flush,
	latestSend,
	holdLookups,
	holdNextCall,
	switchToOtherWorkspace,
	switchBackToUploadWorkspace
} from './uploadLifecycleHarness';
import { sendFileMessage } from '../sendFileMessage';
import { sendFileMessageV2 } from '../sendFileMessageV2';
import { cancelUpload, getUploadPath } from '../utils';
import { hasFileMessage, waitForFileMessage } from '../fileMessage';
import fetch from '../../helpers/fetch';
import { loadVideoThumbnail } from '../../videoThumbnail';

const uploadPath = getUploadPath('file:///tmp/pic.jpg', rid);
const videoUploadPath = getUploadPath('/tmp/clip.mp4', rid);

beforeEach(resetUploadLifecycle);

describe.each([
	['sendFileMessageV2', sendFileMessageV2, { file: { _id: 'file-id', url: '/file' } }],
	['sendFileMessage (servers below 6.10)', sendFileMessage, {}]
])('%s upload after switching workspace', (_name, send, acceptedResponse) => {
	it('gives a new send its own row when the old failed row is removed after switching workspace and back', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		mockRows.get(uploadPath)!.fileId = 'old-file-id';
		const answerShownCheck = holdNextCall<boolean>(hasFileMessage as jest.Mock).answer;

		const second = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		answerShownCheck(false);
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().reject({ status: 500 });
		await expect(second).rejects.toEqual({ status: 500 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
	});

	it('creates the row in the workspace the upload started in', async () => {
		const releaseLookup = holdLookups();
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		releaseLookup();
		await flush();

		expect(mockRows.get(uploadPath)?.error).toBe(false);
		expect(mockSends).toHaveLength(1);
		latestSend().resolve(acceptedResponse);
		await expect(sent).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('creates the row of a video in the workspace it was sent from when switching workspace while its thumbnail is being made', async () => {
		const finishThumbnail = holdNextCall<void>(loadVideoThumbnail as jest.Mock).answer;
		const sent = send(rid, videoFile(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		finishThumbnail();
		await flush();

		expect(mockRows.get(videoUploadPath)?.error).toBe(false);
		expect(mockSends).toHaveLength(1);
		latestSend().reject({ status: 500 });
		await expect(sent).rejects.toEqual({ status: 500 });
		expect(mockRows.get(videoUploadPath)?.error).toBe(true);
	});

	it('marks the row failed where the room sees it after switching workspace and back during the upload', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		latestSend().reject({ status: 500 });

		await expect(sent).rejects.toEqual({ status: 500 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('marks the row failed when the upload fails while switching back, before its workspace database reopens', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		mockWorkspace.server = server;
		latestSend().reject({ status: 500 });

		await expect(sent).rejects.toEqual({ status: 500 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('waits for the message in its own workspace while switching back, before its workspace database reopens', async () => {
		(waitForFileMessage as jest.Mock).mockResolvedValueOnce(false);
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		mockWorkspace.server = server;
		latestSend().reject({ status: 500 });

		await expect(sent).rejects.toEqual({ status: 500 });
		const [waitedDatabase] = (waitForFileMessage as jest.Mock).mock.calls.at(-1);
		expect(waitedDatabase.adapter).toEqual({ dbName: 'server.db' });
	});

	it('marks the row failed where the room sees it while the store already names the next workspace', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		mockWorkspace.server = 'https://next-server';
		latestSend().reject({ status: 500 });

		await expect(sent).rejects.toEqual({ status: 500 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
	});
});

describe('sendFileMessageV2 confirm step after switching workspace', () => {
	it('confirms the upload and settles its row after switching workspace while the file was uploading', async () => {
		mockSeed.place.mockResolvedValueOnce('file:///documents/file-id/pic.jpg');
		let recordAtConfirm: Partial<UploadRow> | undefined;
		(fetch as jest.Mock).mockImplementationOnce(() => {
			const row = mockRows.get(uploadPath);
			recordAtConfirm = { fileId: row?.fileId, cachedFileUri: row?.cachedFileUri };
			return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
		});
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file-upload/file-id/pic.jpg' } });

		await expect(sent).resolves.toBeUndefined();
		expect(fetch).toHaveBeenCalledWith(`${server}/api/v1/rooms.mediaConfirm/${rid}/file-id`, expect.anything());
		expect(recordAtConfirm).toEqual({ fileId: 'file-id', cachedFileUri: 'file:///documents/file-id/pic.jpg' });
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('marks the row failed in its own workspace when the confirmation fails after switching workspace', async () => {
		(fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) });
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).rejects.toThrow('rooms.mediaConfirm failed with status 500');
		expect(mockRows.get(uploadPath)?.error).toBe(true);
	});

	it('saves the file and removes the row where the room sees it after switching workspace and back', async () => {
		let recordAtConfirm: Partial<UploadRow> | undefined;
		(fetch as jest.Mock).mockImplementationOnce(() => {
			recordAtConfirm = { fileId: mockRows.get(uploadPath)?.fileId };
			return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
		});
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		await flush();
		expect(recordAtConfirm).toEqual({ fileId: 'file-id' });
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('marks the confirmation failure where the room sees it after switching workspace and back', async () => {
		(fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) });
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).rejects.toThrow('rooms.mediaConfirm failed with status 500');
		expect(mockRows.get(uploadPath)).toMatchObject({ fileId: 'file-id', error: true });
	});

	it('keeps the row of a new send when a cancelled upload finishes waiting for its message after switching workspace and back', async () => {
		const { answer: finishWaiting, started: waiting } = holdNextCall<boolean>(waitForFileMessage as jest.Mock);
		const first = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });
		await waiting;
		switchToOtherWorkspace();
		switchBackToUploadWorkspace();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		const second = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		expect(mockRows.has(uploadPath)).toBe(true);

		finishWaiting(false);
		await expect(first).resolves.toBeUndefined();
		expect(mockRows.get(uploadPath)?.syncStatus).toBe('synced');

		latestSend().resolve({ file: { _id: 'file-id-2', url: '/file' } });
		await expect(second).resolves.toBeUndefined();
	});
});
