import { renderHook, waitFor } from '@testing-library/react-native';

import { useChooseMedia } from '../useChooseMedia';

jest.mock('expo-document-picker', () => ({
	getDocumentAsync: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

jest.mock('~/lib/hooks/useAppSelector', () => ({
	useAppSelector: jest.fn()
}));

jest.mock('../../context', () => ({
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

const mockOpenCamera = require('~/lib/methods/helpers/ImagePicker/ImagePicker').default.openCamera as jest.Mock;
const mockOpenPicker = require('~/lib/methods/helpers/ImagePicker/ImagePicker').default.openPicker as jest.Mock;
const mockLog = require('~/lib/methods/helpers/log').default as jest.Mock;
const mockGetDocumentAsync = require('expo-document-picker').getDocumentAsync as jest.Mock;
const mockUseAppSelector = require('~/lib/hooks/useAppSelector').useAppSelector as jest.Mock;
const mockUseMessageComposerApi = require('../../context').useMessageComposerApi as jest.Mock;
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

	const pickerActions = [
		{ action: 'takePhoto', picker: mockOpenCamera, permissionCode: 'E_NO_CAMERA_PERMISSION' },
		{ action: 'takeVideo', picker: mockOpenCamera, permissionCode: 'E_NO_CAMERA_PERMISSION' },
		{ action: 'chooseFromLibrary', picker: mockOpenPicker, permissionCode: 'E_NO_LIBRARY_PERMISSION' }
	] as const;

	it.each(pickerActions)('does not report a closed picker from $action', async ({ action, picker }) => {
		picker.mockRejectedValueOnce(Object.assign(new Error('User cancelled image selection'), { code: 'E_PICKER_CANCELLED' }));

		const { result } = renderHook(() => useChooseMedia({ rid: 'room-id', permissionToUpload: true }));

		await result.current[action]();

		expect(picker).toHaveBeenCalled();
		expect(mockLog).not.toHaveBeenCalled();
	});

	it.each(pickerActions)('reports a refused permission from $action', async ({ action, picker, permissionCode }) => {
		const error = Object.assign(new Error('User did not grant permission.'), { code: permissionCode });
		picker.mockRejectedValueOnce(error);

		const { result } = renderHook(() => useChooseMedia({ rid: 'room-id', permissionToUpload: true }));

		await result.current[action]();

		expect(mockLog).toHaveBeenCalledWith(error);
	});
});
