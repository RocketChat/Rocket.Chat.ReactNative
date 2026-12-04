import * as FileSystem from 'expo-file-system/legacy';
import ExpoQuickLook from '@magrinj/expo-quick-look';

import { fileDownloadAndPreview } from '../fileDownload';

jest.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///documents/', downloadAsync: jest.fn() }));
jest.mock('@magrinj/expo-quick-look', () => ({ __esModule: true, default: { previewFile: jest.fn(() => Promise.resolve()) } }));
jest.mock('~/lib/encryption', () => ({ Encryption: { addFileToDecryptFileQueue: jest.fn() } }));
jest.mock('../fetch', () => ({ headers: {} }));
jest.mock('../events', () => ({ __esModule: true, default: { emit: jest.fn() } }));

describe('fileDownloadAndPreview', () => {
	beforeEach(() => jest.clearAllMocks());

	it.each(['file:///tmp/report.pdf', 'content://media/report.pdf'])(
		'previews the local file %s without downloading it',
		async uri => {
			await fileDownloadAndPreview(uri, { title: 'report.pdf' }, 'message-id');

			expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
			expect(ExpoQuickLook.previewFile).toHaveBeenCalledWith({ uri, editingMode: 'createCopy' });
		}
	);
});
