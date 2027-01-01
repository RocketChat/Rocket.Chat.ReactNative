import { renderHook, waitFor } from '@testing-library/react-native';

import { useChooseMedia } from './useChooseMedia';

jest.mock('expo-document-picker', () => ({
	getDocumentAsync: jest.fn()
}));

jest.mock('~/lib/hooks/useAppSelector', () => ({
	useAppSelector: jest.fn()
}));

jest.mock('../context', () => ({
	useMessageComposerApi: jest.fn(),
	MessageInnerContext: require('react').createContext({ getText: jest.fn(() => 'draft'), setInput: jest.fn() })
}));

jest.mock('~/containers/message/stores/MessageActionStore', () => ({
	useMessageActionKind: jest.fn(),
	useQuotedMessageIds: jest.fn(() => []),
	useMessageActionStoreApi: jest.fn(() => ({ getState: () => ({ actions: { setQuoteMessageIds: jest.fn() } }) }))
}));

jest.mock('~/lib/hooks/useAltTextSupported', () => ({
	useAltTextSupported: jest.fn()
}));

jest.mock('~/lib/database/services/Subscription', () => ({
	getSubscriptionByRoomId: jest.fn()
}));

jest.mock('~/lib/database/services/Thread', () => ({
	getThreadById: jest.fn()
}));

jest.mock('~/lib/navigation/appNavigation', () => ({
	navigate: jest.fn()
}));

jest.mock('~/lib/methods/helpers/ImagePicker/ImagePicker', () => ({
	__esModule: true,
	default: {
		openCamera: jest.fn(),
		openPicker: jest.fn()
	}
}));

jest.mock('expo-camera', () => ({
	CameraView: {
		isDocumentScannerAvailable: true,
		scanDocumentAsync: jest.fn()
	}
}));

jest.mock('expo-file-system/legacy', () => ({
	getInfoAsync: jest.fn(),
	moveAsync: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

const mockScanDocumentAsync = require('expo-camera').CameraView.scanDocumentAsync as jest.Mock;
const mockGetInfoAsync = require('expo-file-system/legacy').getInfoAsync as jest.Mock;
const mockMoveAsync = require('expo-file-system/legacy').moveAsync as jest.Mock;
const mockLog = require('~/lib/methods/helpers/log').default as jest.Mock;
const mockGetDocumentAsync = require('expo-document-picker').getDocumentAsync as jest.Mock;
const mockUseAppSelector = require('~/lib/hooks/useAppSelector').useAppSelector as jest.Mock;
const mockUseMessageComposerApi = require('../context').useMessageComposerApi as jest.Mock;
const mockUseMessageActionKind = require('~/containers/message/stores/MessageActionStore').useMessageActionKind as jest.Mock;
const mockUseQuotedMessageIds = require('~/containers/message/stores/MessageActionStore').useQuotedMessageIds as jest.Mock;
const mockUseAltTextSupported = require('~/lib/hooks/useAltTextSupported').useAltTextSupported as jest.Mock;
const mockGetSubscriptionByRoomId = require('~/lib/database/services/Subscription').getSubscriptionByRoomId as jest.Mock;
const mockGetThreadById = require('~/lib/database/services/Thread').getThreadById as jest.Mock;
const mockNavigate = require('~/lib/navigation/appNavigation').navigate as jest.Mock;

describe('useChooseMedia', () => {
	const addAttachments = jest.fn();

	beforeEach(() => {
		jest.clearAllMocks();

		mockUseAppSelector.mockImplementation(selector =>
			selector({
				settings: {
					FileUpload_MediaTypeWhiteList: '*',
					FileUpload_MaxFileSize: 1000
				}
			})
		);
		mockUseMessageComposerApi.mockReturnValue({ addAttachments });
		mockUseMessageActionKind.mockReturnValue(null);
		mockGetSubscriptionByRoomId.mockResolvedValue({ rid: 'room-id', t: 'c' });
		mockGetThreadById.mockResolvedValue({ id: 'thread-id' });
	});

	it('opens ShareView on servers below 8.4', async () => {
		mockUseAltTextSupported.mockReturnValue(false);
		mockGetDocumentAsync.mockResolvedValue({
			canceled: false,
			assets: [{ name: 'legacy.pdf', size: 12, mimeType: 'application/pdf', uri: 'file:///tmp/legacy.pdf' }]
		});

		const { result } = renderHook(() => useChooseMedia({ rid: 'room-id', tmid: 'thread-id', permissionToUpload: true }));

		await result.current.chooseFile();

		await waitFor(() => {
			expect(mockNavigate).toHaveBeenCalledWith(
				'ShareView',
				expect.objectContaining({
					room: expect.objectContaining({ rid: 'room-id' }),
					thread: expect.objectContaining({ id: 'thread-id' }),
					attachments: [
						expect.objectContaining({
							filename: 'legacy.pdf',
							path: 'file:///tmp/legacy.pdf'
						})
					]
				})
			);
		});
		expect(addAttachments).not.toHaveBeenCalled();
	});

	it('keeps inline composer attachments on servers 8.4 and above', async () => {
		mockUseAltTextSupported.mockReturnValue(true);
		mockGetDocumentAsync.mockResolvedValue({
			canceled: false,
			assets: [{ name: 'modern.pdf', size: 12, mimeType: 'application/pdf', uri: 'file:///tmp/modern.pdf' }]
		});

		const { result } = renderHook(() => useChooseMedia({ rid: 'room-id', tmid: 'thread-id', permissionToUpload: true }));

		await result.current.chooseFile();

		await waitFor(() => {
			expect(addAttachments).toHaveBeenCalledWith([
				expect.objectContaining({
					filename: 'modern.pdf',
					path: 'file:///tmp/modern.pdf',
					canUpload: true
				})
			]);
		});
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it('derives a decoded filename from the path when the picker gives no name', async () => {
		mockUseAltTextSupported.mockReturnValue(true);
		mockGetDocumentAsync.mockResolvedValue({
			canceled: false,
			assets: [{ size: 12, mimeType: 'application/pdf', uri: 'file:///tmp/%D0%9F%D1%80%D0%B8%D0%BC%D0%B5%D1%80.pdf' }]
		});

		const { result } = renderHook(() => useChooseMedia({ rid: 'room-id', tmid: 'thread-id', permissionToUpload: true }));

		await result.current.chooseFile();

		await waitFor(() => {
			expect(addAttachments).toHaveBeenCalledWith([expect.objectContaining({ filename: 'Пример.pdf' })]);
		});
	});

	it('keeps the picker name instead of deriving one from an encoded path', async () => {
		mockUseAltTextSupported.mockReturnValue(true);
		mockGetDocumentAsync.mockResolvedValue({
			canceled: false,
			assets: [
				{
					name: 'Пример.pdf',
					size: 12,
					mimeType: 'application/pdf',
					uri: 'file:///tmp/%D0%9F%D1%80%D0%B8%D0%BC%D0%B5%D1%80-copy.pdf'
				}
			]
		});

		const { result } = renderHook(() => useChooseMedia({ rid: 'room-id', tmid: 'thread-id', permissionToUpload: true }));

		await result.current.chooseFile();

		await waitFor(() => {
			expect(addAttachments).toHaveBeenCalledWith([expect.objectContaining({ filename: 'Пример.pdf' })]);
		});
	});

	it('forwards quoted message ids to ShareView as selectedMessages', async () => {
		mockUseAltTextSupported.mockReturnValue(false);
		mockUseMessageActionKind.mockReturnValue('quote');
		mockUseQuotedMessageIds.mockReturnValue(['msg-1', 'msg-2']);
		mockGetDocumentAsync.mockResolvedValue({
			canceled: false,
			assets: [{ name: 'legacy.pdf', size: 12, mimeType: 'application/pdf', uri: 'file:///tmp/legacy.pdf' }]
		});

		const { result } = renderHook(() => useChooseMedia({ rid: 'room-id', tmid: 'thread-id', permissionToUpload: true }));

		await result.current.chooseFile();

		await waitFor(() => expect(mockNavigate).toHaveBeenCalled());
		const { action, startShareView } = mockNavigate.mock.calls[0][1];
		expect(action).toBe('quote');
		expect(startShareView().selectedMessages).toEqual(['msg-1', 'msg-2']);
	});

	it('does not quote the message when the action is edit', async () => {
		mockUseAltTextSupported.mockReturnValue(false);
		mockUseMessageActionKind.mockReturnValue('edit');
		mockUseQuotedMessageIds.mockReturnValue([]);
		mockGetDocumentAsync.mockResolvedValue({
			canceled: false,
			assets: [{ name: 'legacy.pdf', size: 12, mimeType: 'application/pdf', uri: 'file:///tmp/legacy.pdf' }]
		});

		const { result } = renderHook(() => useChooseMedia({ rid: 'room-id', tmid: 'thread-id', permissionToUpload: true }));

		await result.current.chooseFile();

		await waitFor(() => expect(mockNavigate).toHaveBeenCalled());
		const { action, startShareView } = mockNavigate.mock.calls[0][1];
		expect(action).toBe('edit');
		expect(startShareView().selectedMessages).toEqual([]);
	});

	describe('scanDocument', () => {
		const pdfUri = 'file:///tmp/scan.pdf';
		const filenamePattern = /^Scan_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.pdf$/;
		const renamedPathPattern = /^file:\/\/\/tmp\/Scan_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.pdf$/;

		const renderChooseMedia = () =>
			renderHook(() => useChooseMedia({ rid: 'room-id', tmid: 'thread-id', permissionToUpload: true })).result;

		beforeEach(() => {
			mockScanDocumentAsync.mockResolvedValue({ pages: ['file:///tmp/p1.jpg'], pdfUri });
			mockGetInfoAsync.mockResolvedValue({ exists: true, size: 321 });
			mockMoveAsync.mockResolvedValue(undefined);
		});

		it('AC3: calls scanDocumentAsync with exactly requestPdf true and quality 0.8', async () => {
			mockUseAltTextSupported.mockReturnValue(true);
			const result = renderChooseMedia();

			await result.current.scanDocument();

			expect(mockScanDocumentAsync).toHaveBeenCalledTimes(1);
			expect(mockScanDocumentAsync).toHaveBeenCalledWith({ requestPdf: true, quality: 0.8 });
		});

		it('AC4: attaches one PDF inline with the real byte size on servers 8.4 and above', async () => {
			mockUseAltTextSupported.mockReturnValue(true);
			const result = renderChooseMedia();

			await result.current.scanDocument();

			expect(addAttachments).toHaveBeenCalledTimes(1);
			const [attachments] = addAttachments.mock.calls[0];
			expect(attachments).toHaveLength(1);
			expect(mockMoveAsync).toHaveBeenCalledWith({ from: pdfUri, to: attachments[0].path });
			expect(mockGetInfoAsync).toHaveBeenCalledWith(attachments[0].path);
			expect(attachments[0].path).toBe(`file:///tmp/${attachments[0].filename}`);
			expect(attachments[0]).toEqual(
				expect.objectContaining({
					mime: 'application/pdf',
					path: expect.stringMatching(renamedPathPattern),
					size: 321,
					canUpload: true,
					filename: expect.stringMatching(filenamePattern)
				})
			);
			expect(mockNavigate).not.toHaveBeenCalled();
		});

		it('AC4: opens ShareView with the scanned PDF below servers 8.4', async () => {
			mockUseAltTextSupported.mockReturnValue(false);
			const result = renderChooseMedia();

			await result.current.scanDocument();

			await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
			expect(mockNavigate).toHaveBeenCalledWith(
				'ShareView',
				expect.objectContaining({
					room: expect.objectContaining({ rid: 'room-id' }),
					thread: expect.objectContaining({ id: 'thread-id' }),
					attachments: [
						expect.objectContaining({
							mime: 'application/pdf',
							path: expect.stringMatching(renamedPathPattern),
							size: 321,
							filename: expect.stringMatching(filenamePattern)
						})
					]
				})
			);
			expect(addAttachments).not.toHaveBeenCalled();
		});

		it('AC4: attaches size 0 when getInfoAsync reports the file does not exist', async () => {
			mockUseAltTextSupported.mockReturnValue(true);
			mockGetInfoAsync.mockResolvedValue({ exists: false });
			const result = renderChooseMedia();

			await result.current.scanDocument();

			expect(addAttachments).toHaveBeenCalledTimes(1);
			expect(addAttachments.mock.calls[0][0]).toEqual([
				expect.objectContaining({ path: expect.stringMatching(renamedPathPattern), size: 0 })
			]);
		});

		it('AC5: attaches nothing and does not navigate when the scan is cancelled', async () => {
			mockUseAltTextSupported.mockReturnValue(true);
			mockScanDocumentAsync.mockResolvedValue(null);
			const result = renderChooseMedia();

			await result.current.scanDocument();

			expect(mockScanDocumentAsync).toHaveBeenCalledTimes(1);
			expect(addAttachments).not.toHaveBeenCalled();
			expect(mockNavigate).not.toHaveBeenCalled();
			expect(mockLog).not.toHaveBeenCalled();
		});

		it('AC5: attaches nothing and does not navigate when the result has no pdfUri', async () => {
			mockUseAltTextSupported.mockReturnValue(false);
			mockScanDocumentAsync.mockResolvedValue({ pages: ['file:///tmp/p1.jpg'] });
			const result = renderChooseMedia();

			await result.current.scanDocument();

			expect(mockScanDocumentAsync).toHaveBeenCalledTimes(1);
			expect(addAttachments).not.toHaveBeenCalled();
			expect(mockNavigate).not.toHaveBeenCalled();
		});

		it('AC6: logs the error and attaches nothing when the scanner rejects', async () => {
			mockUseAltTextSupported.mockReturnValue(true);
			const error = new Error('DocumentScannerUnavailable');
			mockScanDocumentAsync.mockRejectedValue(error);
			const result = renderChooseMedia();

			await expect(result.current.scanDocument()).resolves.toBeUndefined();

			expect(mockScanDocumentAsync).toHaveBeenCalledTimes(1);
			expect(mockLog).toHaveBeenCalledWith(error);
			expect(addAttachments).not.toHaveBeenCalled();
			expect(mockNavigate).not.toHaveBeenCalled();
		});

		it('AC6: logs the error and attaches nothing when renaming the PDF fails', async () => {
			mockUseAltTextSupported.mockReturnValue(true);
			const error = new Error('move failed');
			mockMoveAsync.mockRejectedValue(error);
			const result = renderChooseMedia();

			await result.current.scanDocument();

			expect(mockLog).toHaveBeenCalledWith(error);
			expect(addAttachments).not.toHaveBeenCalled();
		});

		it('AC7: marks a scan above FileUpload_MaxFileSize as canUpload false with error-file-too-large', async () => {
			mockUseAltTextSupported.mockReturnValue(true);
			mockGetInfoAsync.mockResolvedValue({ exists: true, size: 1001 });
			const result = renderChooseMedia();

			await result.current.scanDocument();

			expect(addAttachments).toHaveBeenCalledTimes(1);
			expect(addAttachments.mock.calls[0][0]).toEqual([
				expect.objectContaining({ size: 1001, canUpload: false, error: 'error-file-too-large' })
			]);
		});

		it('AC7: marks the PDF as canUpload false with error-invalid-file-type when the allow-list excludes it', async () => {
			mockUseAltTextSupported.mockReturnValue(true);
			mockUseAppSelector.mockImplementation(selector =>
				selector({ settings: { FileUpload_MediaTypeWhiteList: 'image/*', FileUpload_MaxFileSize: 1000 } })
			);
			const result = renderChooseMedia();

			await result.current.scanDocument();

			expect(addAttachments).toHaveBeenCalledTimes(1);
			expect(addAttachments.mock.calls[0][0]).toEqual([
				expect.objectContaining({ mime: 'application/pdf', canUpload: false, error: 'error-invalid-file-type' })
			]);
		});

		it('AC1: exposes isDocumentScannerAvailable from CameraView', () => {
			mockUseAltTextSupported.mockReturnValue(true);
			const result = renderChooseMedia();

			expect(result.current.isDocumentScannerAvailable).toBe(true);
		});
	});
});
