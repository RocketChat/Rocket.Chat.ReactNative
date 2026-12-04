import { Encryption } from '~/lib/encryption';
import { sendFileMessageV2 } from '../sendFileMessageV2';
import { createUploadRecord, markUploadAsError } from '../utils';

jest.mock('../waitForSentMessage', () => ({ waitForSentMessage: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: {} } }));
jest.mock('~/lib/encryption', () => ({ Encryption: { encryptFile: jest.fn() } }));
jest.mock('../utils', () => ({
	beginUploadAttempt: jest.fn(() => ({ start: jest.fn(), cancel: jest.fn() })),
	isAttemptCancelled: jest.fn(() => false),
	endUploadAttempt: jest.fn(),
	createUploadRecord: jest.fn(),
	markUploadAsError: jest.fn(),
	copyFileToCacheDirectoryIfNeeded: jest.fn()
}));

const uploadRecord = { id: '/tmp/pic.jpg-room-id' };
const fileInfo = { rid: 'room-id', path: '/tmp/pic.jpg', name: 'pic.jpg' } as any;

describe('sendFileMessageV2', () => {
	it('marks the upload as failed when encryption throws before the upload starts', async () => {
		const encryptionError = new Error('Room encryption key is not available');
		(createUploadRecord as jest.Mock).mockResolvedValue(['/tmp/pic.jpg-room-id', uploadRecord]);
		(Encryption.encryptFile as jest.Mock).mockRejectedValue(encryptionError);
		jest.spyOn(console, 'error').mockImplementation(() => {});

		await expect(
			sendFileMessageV2('room-id', fileInfo, undefined, 'https://server', { id: 'user-id', token: 'token' })
		).rejects.toBe(encryptionError);
		expect(markUploadAsError).toHaveBeenCalledWith(uploadRecord);
	});
});
