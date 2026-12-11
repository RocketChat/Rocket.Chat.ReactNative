import {
	resetUploadLifecycle,
	mockRows,
	mockSends,
	mockCancelledSends,
	mockWritesToDeletedRows,
	mockFailures,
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
	holdWrites,
	holdNextCall
} from './uploadLifecycleHarness';

import { Alert } from 'react-native';
import { copyAsync } from 'expo-file-system/legacy';

import { sendFileMessage } from '../sendFileMessage';
import { sendFileMessageV2 } from '../sendFileMessageV2';
import { cancelUpload, getUploadPath, isUploadActive, settleInactiveUploads } from '../utils';
import { hasFileMessage, waitForFileMessage } from '../fileMessage';
import { startSeedingSentMediaCache } from '../seedSentMediaCache';
import fetch from '../../helpers/fetch';
import { Encryption } from '~/lib/encryption';
import log from '../../helpers/log';
import { loadVideoThumbnail } from '../../videoThumbnail';

const uploadPath = getUploadPath('file:///tmp/pic.jpg', rid);
const videoUploadPath = getUploadPath('/tmp/clip.mp4', rid);

beforeEach(resetUploadLifecycle);

describe.each([
	['sendFileMessageV2', sendFileMessageV2, { file: { _id: 'file-id', url: '/file' } }],
	['sendFileMessage (servers below 6.10)', sendFileMessage, {}]
])('%s upload lifecycle', (_name, send, acceptedResponse) => {
	it('sends the same file again after the server rejected it', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		expect(mockRows.get(uploadPath)?.error).toBe(true);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(Alert.alert).not.toHaveBeenCalled();
		expect(mockSends).toHaveLength(2);
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('sends the same file again after it was sent', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);
		await expect(first).resolves.toBeUndefined();
		await flush();
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(Alert.alert).not.toHaveBeenCalled();
		expect(mockSends).toHaveLength(2);
		latestSend().resolve(acceptedResponse);
		await second;
	});

	it('refuses a second send while the first is uploading, without failing the running upload', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();

		await expect(send(rid, file(), undefined, server, user)).resolves.toBeUndefined();
		expect(Alert.alert).toHaveBeenCalledWith('FileUpload_Error', 'Upload_in_progress');
		expect(mockRows.get(uploadPath)?.error).toBe(false);
		expect(mockSends).toHaveLength(1);

		latestSend().resolve(acceptedResponse);
		await expect(first).resolves.toBeUndefined();
	});

	it('settles a cancelled upload quietly and lets the file be sent again', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		mockCancelledSends[0].reject(new Error('Upload Cancelled'));
		await expect(first).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(Alert.alert).not.toHaveBeenCalled();
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
	});

	it('keeps the new upload running when a cancelled upload settles after the file was sent again', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(mockSends).toHaveLength(2);

		mockCancelledSends[0].reject(new Error('Upload Cancelled'));
		await expect(first).resolves.toBeUndefined();
		expect(mockRows.get(uploadPath)?.error).toBe(false);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(true);

		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		await flush();
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);
	});

	it('marks the row failed when the server rejects a file that was copied to the cache first', async () => {
		const sharedPath = 'content://media/pic.jpg';
		const sent = send(rid, { ...file(), path: sharedPath }, undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(sent).rejects.toEqual({ status: 403 });
		expect(mockRows.get(getUploadPath(sharedPath, rid))?.error).toBe(true);
	});

	it('does not send a file whose upload was cancelled while it was being prepared', async () => {
		const sharedPath = 'content://media/pic.jpg';
		const finishCopy = holdNextCall<void>(copyAsync as jest.Mock).answer;
		const sent = send(rid, { ...file(), path: sharedPath }, undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(getUploadPath(sharedPath, rid)) as any, rid);
		finishCopy();

		await expect(sent).resolves.toBeUndefined();
		expect(mockSends).toHaveLength(0);
		expect(mockRows.has(getUploadPath(sharedPath, rid))).toBe(false);
	});

	it('finishes sending once the server accepts the file, and removes the row when its message arrives', async () => {
		const deliverMessage = holdNextCall<boolean>(waitForFileMessage as jest.Mock).answer;
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);

		await expect(sent).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(true);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(true);

		deliverMessage(true);
		await flush();
		expect(mockRows.has(uploadPath)).toBe(false);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);
	});

	it('makes the video thumbnail before showing the upload, so the upload and its sent message show it at once', async () => {
		const video = videoFile();
		const finishThumbnail = holdNextCall<void>(loadVideoThumbnail as jest.Mock).answer;
		const sent = send(rid, video, undefined, server, user);
		await flush();
		expect(loadVideoThumbnail).toHaveBeenCalledWith('file:///tmp/clip.mp4', expect.any(Function));
		expect(mockRows.has(videoUploadPath)).toBe(false);

		finishThumbnail();
		await flush();
		expect(mockRows.has(videoUploadPath)).toBe(true);
		latestSend().resolve(acceptedResponse);
		await expect(sent).resolves.toBeUndefined();
	});

	it('sends a video whose thumbnail cannot be made', async () => {
		(loadVideoThumbnail as jest.Mock).mockRejectedValueOnce(new Error('no frame'));
		const sent = send(rid, { ...file(), path: '/tmp/clip.mp4', type: 'video/mp4' }, undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);
		await expect(sent).resolves.toBeUndefined();
	});

	it('does not make a thumbnail for a video type the app cannot play', async () => {
		const sent = send(rid, { ...file(), path: '/tmp/clip.webm', type: 'video/webm' }, undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);
		await sent;
		expect(loadVideoThumbnail).not.toHaveBeenCalled();
	});

	it('does not make a thumbnail for an image', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve(acceptedResponse);
		await sent;
		expect(loadVideoThumbnail).not.toHaveBeenCalled();
	});

	it('keeps an upload whose file is still being prepared from being marked failed', async () => {
		const sharedPath = 'content://media/pic.jpg';
		const finishCopy = holdNextCall<void>(copyAsync as jest.Mock).answer;
		const sent = send(rid, { ...file(), path: sharedPath }, undefined, server, user);
		await flush();
		const row = mockRows.get(getUploadPath(sharedPath, rid));
		await settleInactiveUploads([{ ...row, path: sharedPath } as any], rid);
		expect(row?.error).toBe(false);

		finishCopy();
		await flush();
		latestSend().resolve(acceptedResponse);
		await expect(sent).resolves.toBeUndefined();
	});

	it('ignores Try again while the same upload is still running', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });

		const retry = send(rid, file(), undefined, server, user, true);
		const secondTap = send(rid, file(), undefined, server, user, true);
		await expect(secondTap).resolves.toBeUndefined();
		await flush();
		expect(mockSends).toHaveLength(2);
		expect(Alert.alert).not.toHaveBeenCalled();

		latestSend().resolve(acceptedResponse);
		await expect(retry).resolves.toBeUndefined();
	});

	it('removes a failed upload on Try again when its sent message is already stored, without sending it again', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 500 });
		await expect(first).rejects.toEqual({ status: 500 });
		mockRows.get(uploadPath)!.fileId = 'file-id';
		(hasFileMessage as jest.Mock).mockResolvedValueOnce(true);

		await expect(send(rid, file(), undefined, server, user, true)).resolves.toBeUndefined();

		expect(hasFileMessage).toHaveBeenCalledWith(expect.anything(), { rid, fileId: 'file-id' });
		expect(mockSends).toHaveLength(1);
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('sends the file again when the message of its failed upload was posted after all', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 500 });
		await expect(first).rejects.toEqual({ status: 500 });
		const failedRow = mockRows.get(uploadPath)!;
		failedRow.fileId = 'file-id';
		(hasFileMessage as jest.Mock).mockResolvedValueOnce(true);

		const second = send(rid, file(), undefined, server, user);
		await flush();
		expect(mockSends).toHaveLength(2);
		expect(failedRow.syncStatus).toBe('deleted');
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		expect(Alert.alert).not.toHaveBeenCalled();

		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('keeps a new send of the same video running when its old failed row is removed while the thumbnail is being made', async () => {
		const video = videoFile();
		const first = send(rid, video, undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		const finishThumbnail = holdNextCall<void>(loadVideoThumbnail as jest.Mock).answer;

		const second = send(rid, video, undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(videoUploadPath) as any, rid);
		finishThumbnail();
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(videoUploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(log).not.toHaveBeenCalled();
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('keeps the row of a new send that found it before Remove was tapped on it', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		const failedRow = mockRows.get(uploadPath)!;
		failedRow.fileId = 'old-file-id';
		const answerShownCheck = holdNextCall<boolean>(hasFileMessage as jest.Mock).answer;

		const second = send(rid, file(), undefined, server, user);
		await flush();
		const removing = cancelUpload(failedRow as any, rid);
		answerShownCheck(false);
		await removing;
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('keeps the row of a new send that took over the old failed row while Remove was being written', async () => {
		const first = send(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		const failedRow = mockRows.get(uploadPath);

		const releaseWrites = holdWrites();
		const second = send(rid, file(), undefined, server, user);
		await flush();
		const removing = cancelUpload(failedRow as any, rid);
		releaseWrites();
		await removing;
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
	});

	it('does nothing on Try again when the row is removed while its video thumbnail is being made', async () => {
		const video = videoFile();
		const first = send(rid, video, undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });
		await expect(first).rejects.toEqual({ status: 403 });
		const finishThumbnail = holdNextCall<void>(loadVideoThumbnail as jest.Mock).answer;

		const retry = send(rid, video, undefined, server, user, true);
		await flush();
		await cancelUpload(mockRows.get(videoUploadPath) as any, rid);
		finishThumbnail();

		await expect(retry).resolves.toBeUndefined();
		expect(mockSends).toHaveLength(1);
		expect(mockRows.has(videoUploadPath)).toBe(false);
	});

	it('cancels the upload that owns the row', async () => {
		const sent = send(rid, file(), undefined, server, user);
		await flush();

		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		mockCancelledSends[0].reject(new Error('Upload Cancelled'));

		await expect(sent).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
		expect(isUploadActive('file:///tmp/pic.jpg', rid)).toBe(false);
	});

	it('sends the same file again while Remove is still deleting its row', async () => {
		send(rid, file(), undefined, server, user);
		await flush();

		const releaseWrites = holdWrites();
		const removing = cancelUpload(mockRows.get(uploadPath) as any, rid);
		const second = send(rid, file(), undefined, server, user);
		await flush();
		releaseWrites();
		await removing;
		await flush();

		expect(mockSends).toHaveLength(2);
		expect(mockRows.get(uploadPath)).toMatchObject({ error: false, syncStatus: 'synced' });
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockWritesToDeletedRows).toEqual([]);
	});

	it('marks the row failed when copying the file to the cache fails, and lets the file be sent again', async () => {
		const sharedPath = 'content://media/pic.jpg';
		const copyError = new Error('copy failed');
		(copyAsync as jest.Mock).mockRejectedValueOnce(copyError);
		await expect(send(rid, { ...file(), path: sharedPath }, undefined, server, user)).rejects.toBe(copyError);
		expect(mockRows.get(getUploadPath(sharedPath, rid))?.error).toBe(true);
		expect(isUploadActive(sharedPath, rid)).toBe(false);

		const second = send(rid, { ...file(), path: sharedPath }, undefined, server, user);
		await flush();
		expect(Alert.alert).not.toHaveBeenCalled();
		expect(mockSends).toHaveLength(1);
		latestSend().resolve(acceptedResponse);
		await expect(second).resolves.toBeUndefined();
		expect(mockRows.has(getUploadPath(sharedPath, rid))).toBe(false);
	});
});

describe('sendFileMessageV2 confirm step', () => {
	it('starts caching the picked file while its bytes upload, and places the copy only once the server answers', async () => {
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();

		expect(startSeedingSentMediaCache).toHaveBeenCalledTimes(1);
		expect(mockSeed.place).not.toHaveBeenCalled();

		latestSend().resolve({ file: { _id: 'file-id', url: '/file-upload/file-id/pic.jpg' } });
		await expect(sent).resolves.toBeUndefined();
		expect(mockSeed.place).toHaveBeenCalledTimes(1);
	});

	it('discards the cache copy of an upload the server rejects', async () => {
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().reject({ status: 403 });

		await expect(sent).rejects.toEqual({ status: 403 });
		expect(mockSeed.place).not.toHaveBeenCalled();
		expect(mockSeed.discard).toHaveBeenCalledTimes(1);
	});

	it('discards the cache copy of an upload cancelled while its bytes upload', async () => {
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(mockSeed.place).not.toHaveBeenCalled();
		expect(mockSeed.discard).toHaveBeenCalledTimes(1);
	});

	it('does not cache the file on servers below 6.10, where the message exists before the upload answers', async () => {
		const sent = sendFileMessage(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({});

		await expect(sent).resolves.toBeUndefined();
		expect(startSeedingSentMediaCache).not.toHaveBeenCalled();
	});

	it('stores the uploaded file id and the cached copy before confirming', async () => {
		mockSeed.place.mockResolvedValueOnce('file:///documents/file-id/pic.jpg');
		let recordAtConfirm: Partial<UploadRow> | undefined;
		(fetch as jest.Mock).mockImplementationOnce(() => {
			const row = mockRows.get(uploadPath);
			recordAtConfirm = { fileId: row?.fileId, cachedFileUri: row?.cachedFileUri };
			return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
		});
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file-upload/file-id/pic.jpg' } });
		await expect(sent).resolves.toBeUndefined();

		expect(recordAtConfirm).toEqual({ fileId: 'file-id', cachedFileUri: 'file:///documents/file-id/pic.jpg' });
		expect(startSeedingSentMediaCache).toHaveBeenCalledWith({ fileInfo: expect.objectContaining({ path: file().path }), server });
		expect(mockSeed.place).toHaveBeenCalledWith({ fileUrl: '/file-upload/file-id/pic.jpg', user });
		expect(waitForFileMessage).toHaveBeenLastCalledWith(expect.anything(), { rid, tmid: undefined, fileId: 'file-id' });
	});

	it('does not confirm a file whose upload was cancelled once its bytes were sent', async () => {
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(fetch).not.toHaveBeenCalled();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('removes the row instead of failing it when the confirmation errors but the message arrives', async () => {
		(fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
		(waitForFileMessage as jest.Mock).mockResolvedValueOnce(true);
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('marks the row failed when encryption throws before the upload starts', async () => {
		const encryptionError = new Error('Room encryption key is not available');
		(Encryption.encryptFile as jest.Mock).mockRejectedValueOnce(encryptionError);

		await expect(sendFileMessageV2(rid, file(), undefined, server, user)).rejects.toBe(encryptionError);
		expect(mockRows.get(uploadPath)?.error).toBe(true);
		expect(mockSends).toHaveLength(0);
	});

	it('does not cache an encrypted file before confirming it', async () => {
		(Encryption.encryptFile as jest.Mock).mockImplementationOnce((_rid: string, picked: unknown) =>
			Promise.resolve({ file: picked, getContent: undefined, fileContent: { algorithm: 'rc.v1.aes-sha2', ciphertext: 'secret' } })
		);
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file-upload/file-id/pic.jpg' } });

		await expect(sent).resolves.toBeUndefined();
		expect(startSeedingSentMediaCache).not.toHaveBeenCalled();
		expect(waitForFileMessage).toHaveBeenLastCalledWith(expect.anything(), { rid, tmid: undefined, fileId: 'file-id' });
	});

	it.each([
		['never arrives', false],
		['arrives', true]
	])(
		'settles quietly when the upload is cancelled while waiting for the message of a failed confirmation that %s',
		async (_arrival, messageArrives) => {
			(fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
			const { answer: finishWaiting, started: waiting } = holdNextCall<boolean>(waitForFileMessage as jest.Mock);
			const sent = sendFileMessageV2(rid, file(), undefined, server, user);
			await flush();
			latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });
			await waiting;
			await cancelUpload(mockRows.get(uploadPath) as any, rid);
			finishWaiting(messageArrives);

			await expect(sent).resolves.toBeUndefined();
			expect(mockRows.has(uploadPath)).toBe(false);
			expect(log).not.toHaveBeenCalled();
			expect(mockWritesToDeletedRows).toEqual([]);
		}
	);

	it('does not save the uploaded file on a row cancelled while the file was being cached', async () => {
		const { answer: finishCaching, started: caching } = holdNextCall<string | null>(mockSeed.place);
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });
		await caching;
		await cancelUpload(mockRows.get(uploadPath) as any, rid);
		finishCaching('file:///documents/file-id/pic.jpg');

		await expect(sent).resolves.toBeUndefined();
		expect(mockWritesToDeletedRows).toEqual([]);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('looks for a thread reply in its thread', async () => {
		(fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
		(waitForFileMessage as jest.Mock).mockResolvedValueOnce(true);
		const sent = sendFileMessageV2(rid, file(), 'thread-id', server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(waitForFileMessage).toHaveBeenCalledWith(expect.anything(), { rid, tmid: 'thread-id', fileId: 'file-id' });
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('still confirms the upload when saving its file id locally fails', async () => {
		mockFailures.nextUpdate = new Error('disk full');
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).resolves.toBeUndefined();
		expect(fetch).toHaveBeenCalledWith(`${server}/api/v1/rooms.mediaConfirm/${rid}/file-id`, expect.anything());
		expect(log).toHaveBeenCalledWith(new Error('disk full'));
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('does not post the file again on Try again tapped while Remove is still deleting a row whose message arrived late', async () => {
		(fetch as jest.Mock).mockRejectedValueOnce(new Error('Network request failed'));
		const first = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });
		await expect(first).rejects.toThrow('Network request failed');
		expect(mockRows.get(uploadPath)).toMatchObject({ error: true, fileId: 'file-id' });
		(hasFileMessage as jest.Mock).mockResolvedValue(true);

		const releaseLookups = holdLookups();
		const releaseWrites = holdWrites();
		const removing = cancelUpload(mockRows.get(uploadPath) as any, rid);
		const retry = sendFileMessageV2(rid, file(), undefined, server, user, true);
		await flush();
		releaseWrites();
		await removing;
		releaseLookups();
		await flush();

		expect(mockSends).toHaveLength(1);
		await expect(retry).resolves.toBeUndefined();
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(mockRows.has(uploadPath)).toBe(false);
	});

	it('marks the row failed when the server rejects the media confirmation', async () => {
		(fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({}) });
		const sent = sendFileMessageV2(rid, file(), undefined, server, user);
		await flush();
		latestSend().resolve({ file: { _id: 'file-id', url: '/file' } });

		await expect(sent).rejects.toThrow('rooms.mediaConfirm failed with status 500');
		expect(mockRows.get(uploadPath)?.error).toBe(true);
	});
});
