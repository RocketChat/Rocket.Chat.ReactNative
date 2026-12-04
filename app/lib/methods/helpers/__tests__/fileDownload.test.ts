import * as FileSystem from 'expo-file-system/legacy';
import ExpoQuickLook from '@magrinj/expo-quick-look';

import { fileDownloadAndPreview } from '../fileDownload';

jest.mock('expo-file-system/legacy', () => ({
	documentDirectory: 'file:///documents/',
	cacheDirectory: 'file:///cache/',
	downloadAsync: jest.fn(),
	copyAsync: jest.fn(() => Promise.resolve())
}));
jest.mock('@magrinj/expo-quick-look', () => ({ __esModule: true, default: { previewFile: jest.fn(() => Promise.resolve()) } }));
jest.mock('~/lib/encryption', () => ({ Encryption: { addFileToDecryptFileQueue: jest.fn() } }));
jest.mock('../fetch', () => ({ headers: {} }));
jest.mock('../events', () => ({ __esModule: true, default: { emit: jest.fn() } }));

describe('fileDownloadAndPreview', () => {
	beforeEach(() => jest.clearAllMocks());

	it('previews a local file without downloading it', async () => {
		await fileDownloadAndPreview('file:///tmp/report.pdf', { title: 'report.pdf' }, 'message-id');

		expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
		expect(ExpoQuickLook.previewFile).toHaveBeenCalledWith({ uri: 'file:///tmp/report.pdf', editingMode: 'createCopy' });
	});

	it('previews a picked content uri from a cached copy, since the previewer opens only file paths', async () => {
		await fileDownloadAndPreview('content://media/report.pdf', { title: 'report.pdf' }, 'message-id');

		expect(FileSystem.copyAsync).toHaveBeenCalledWith({ from: 'content://media/report.pdf', to: 'file:///cache/report.pdf' });
		expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
		expect(ExpoQuickLook.previewFile).toHaveBeenCalledWith({ uri: 'file:///cache/report.pdf', editingMode: 'createCopy' });
	});
});
