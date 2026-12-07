import { copyAsync, makeDirectoryAsync } from 'expo-file-system/legacy';

import { getMediaCache } from '../../handleMediaDownload';
import { seedSentMediaCache } from '../seedSentMediaCache';

jest.mock('expo-file-system/legacy', () => ({
	documentDirectory: 'file:///documents/',
	getInfoAsync: jest.fn((path: string) =>
		Promise.resolve(path.endsWith('/') ? { exists: true, isDirectory: true } : { exists: false })
	),
	makeDirectoryAsync: jest.fn(() => Promise.resolve()),
	copyAsync: jest.fn(() => Promise.resolve())
}));
jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: () => ({ server: { server: 'https://server.com' }, settings: { FileUpload_ProtectFiles: true } }) }
}));
jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: {} } }));
jest.mock('~/lib/encryption', () => ({ Encryption: {} }));
jest.mock('~/lib/database/services/Message', () => ({ getMessageById: jest.fn() }));
jest.mock('~/lib/database/services/Thread', () => ({ getThreadById: jest.fn() }));
jest.mock('~/lib/database/services/ThreadMessage', () => ({ getThreadMessageById: jest.fn() }));

const user = { id: 'user-id', token: 'token' };
const server = 'https://server.com';

beforeEach(() => {
	(copyAsync as jest.Mock).mockClear();
	(makeDirectoryAsync as jest.Mock).mockClear();
});

describe('seedSentMediaCache', () => {
	it('copies the picked file to where the sent message looks for its media', async () => {
		const fileUrl = '/file-upload/file-id/my%20pic.jpg';
		await seedSentMediaCache({
			fileInfo: { path: '/private/tmp/my pic.jpg', type: 'image/jpeg', size: 1 },
			fileUrl,
			server,
			user
		});

		const sentMessageCache = await getMediaCache({
			type: 'image',
			mimeType: 'image/jpeg',
			urlToCache: `${server}${fileUrl}?rc_token=token&rc_uid=user-id`
		});
		expect(sentMessageCache).toEqual({ exists: false });
		const checkedPath = (require('expo-file-system/legacy').getInfoAsync as jest.Mock).mock.calls.at(-1)[0];
		expect(copyAsync).toHaveBeenCalledWith({ from: 'file:///private/tmp/my pic.jpg', to: checkedPath });
		expect(checkedPath).toMatch(/^file:\/\/\/documents\/.+\/file-id\/.+\.jpg$/);
	});

	it('leaves the cache alone for a file that is not image, video or audio', async () => {
		await seedSentMediaCache({
			fileInfo: { path: 'file:///tmp/report.pdf', type: 'application/pdf', size: 1 },
			fileUrl: '/file-upload/file-id/report.pdf',
			server,
			user
		});

		expect(copyAsync).not.toHaveBeenCalled();
	});
});
