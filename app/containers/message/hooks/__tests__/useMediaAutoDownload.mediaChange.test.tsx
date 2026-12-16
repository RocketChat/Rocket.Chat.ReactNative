import { type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { renderHook, waitFor } from '@testing-library/react-native';

import { useMediaAutoDownload } from '../useMediaAutoDownload';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { MessageRoomProvider, type MessageRoomState } from '~/containers/message/stores/MessageRoomStore';
import { mockedStore } from '~/reducers/mockedStore';
import { setUser } from '~/actions/login';
import { selectServerSuccess } from '~/actions/server';
import { type IAttachment } from '~/definitions/IAttachment';
import { type IUserMessage, type TAnyMessageModel } from '~/definitions/IMessage';
import { downloadMediaFile, getMediaCache, isDownloadActive } from '~/lib/methods/handleMediaDownload';
import { fetchAutoDownloadEnabled } from '~/lib/methods/autoDownloadPreference';
import { isImageBase64 } from '~/lib/methods/isImageBase64';
import { store } from '~/lib/store/auxStore';

jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: jest.fn() }
}));

jest.mock('~/lib/methods/handleMediaDownload', () => ({
	downloadMediaFile: jest.fn(),
	getMediaCache: jest.fn(),
	isDownloadActive: jest.fn(),
	cancelDownload: jest.fn()
}));

jest.mock('~/lib/methods/autoDownloadPreference', () => ({
	fetchAutoDownloadEnabled: jest.fn()
}));

jest.mock('~/lib/methods/isImageBase64', () => ({
	isImageBase64: jest.fn()
}));

const mockDownloadMediaFile = downloadMediaFile as jest.Mock;
const mockGetMediaCache = getMediaCache as jest.Mock;
const mockIsDownloadActive = isDownloadActive as jest.Mock;
const mockFetchAutoDownloadEnabled = fetchAutoDownloadEnabled as jest.Mock;
const mockIsImageBase64 = isImageBase64 as jest.Mock;
const mockGetState = store.getState as jest.Mock;

const IMAGE_A = 'https://open.rocket.chat/a.png';
const IMAGE_B = 'https://open.rocket.chat/b.png';
const USER = { id: 'user-1', username: 'john', token: 'token' };

mockedStore.dispatch(setUser(USER));
mockedStore.dispatch(selectServerSuccess({ server: 'https://open.rocket.chat', version: '', name: '' }));

const renderMediaHook = ({
	file,
	author,
	showAttachment,
	ctx = {}
}: {
	file: IAttachment;
	author?: IUserMessage;
	showAttachment?: (file: IAttachment) => void;
	ctx?: Partial<MessageRoomState>;
}) => {
	const contextValue: Partial<MessageRoomState> = { ...ctx };
	const item = { id: 'msg-1' } as unknown as TAnyMessageModel;
	const wrapper = ({ children }: { children: ReactNode }) => (
		<Provider store={mockedStore}>
			<MessageRoomProvider {...contextValue}>
				<MessageProvider item={item}>{children}</MessageProvider>
			</MessageRoomProvider>
		</Provider>
	);
	return renderHook(
		(props: { file: IAttachment; author?: IUserMessage; showAttachment?: (file: IAttachment) => void }) =>
			useMediaAutoDownload(props),
		{
			wrapper,
			initialProps: { file, author, showAttachment }
		}
	);
};

describe('useMediaAutoDownload when the media url changes in place', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockGetState.mockReturnValue({ settings: { FileUpload_ProtectFiles: false } });
		mockIsImageBase64.mockReturnValue(false);
		mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://a' });
		mockIsDownloadActive.mockReturnValue(false);
		mockFetchAutoDownloadEnabled.mockReturnValue(false);
		mockDownloadMediaFile.mockResolvedValue('file://downloaded');
	});

	it('stops returning the previous local file once the image url changes', async () => {
		const { result, rerender } = renderMediaHook({ file: { image_url: IMAGE_A } });
		await waitFor(() => expect(result.current.fileUri).toBe('file://a'));

		rerender({ file: { image_url: IMAGE_B } });

		expect(result.current.url).toBe(IMAGE_B);
		expect(result.current.fileUri).toBe(IMAGE_B);
	});

	it('keeps the local file when only the metadata changes', async () => {
		const { result, rerender } = renderMediaHook({ file: { image_url: IMAGE_A, title: 'a.png' } });
		await waitFor(() => expect(result.current.fileUri).toBe('file://a'));

		rerender({ file: { image_url: IMAGE_A, title: 'renamed.png' } });

		expect(result.current.fileUri).toBe('file://a');
	});

	it('opens the new image, not the previous local file, when pressed after the url changes', async () => {
		const showAttachment = jest.fn();
		const { result, rerender } = renderMediaHook({ file: { image_url: IMAGE_A }, showAttachment });
		await waitFor(() => expect(result.current.fileUri).toBe('file://a'));

		rerender({ file: { image_url: IMAGE_B }, showAttachment });
		result.current.onPress();

		expect(result.current.currentFile.title_link).toBeUndefined();
		expect(showAttachment).not.toHaveBeenCalledWith(expect.objectContaining({ title_link: 'file://a' }));
	});
});
