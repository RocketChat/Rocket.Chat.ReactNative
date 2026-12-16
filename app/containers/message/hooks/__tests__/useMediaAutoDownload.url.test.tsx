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

const URL = 'https://open.rocket.chat/file.png';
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

describe('useMediaAutoDownload url and fileUri', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockGetState.mockReturnValue({ settings: { FileUpload_ProtectFiles: false } });
		mockIsImageBase64.mockReturnValue(false);
		mockGetMediaCache.mockResolvedValue({ exists: false });
		mockIsDownloadActive.mockReturnValue(false);
		mockFetchAutoDownloadEnabled.mockReturnValue(false);
		mockDownloadMediaFile.mockResolvedValue('file://downloaded');
	});

	it('treats a title_link as local only when it starts with file://', () => {
		const remote = 'https://open.rocket.chat/file-upload/x/a.png?redirect=file://y';
		const { result } = renderMediaHook({ file: { image_url: URL, title_link: remote } });
		expect(result.current.url).toBe(remote);
	});

	it('builds url from the stored title_link, not from the downloaded file', async () => {
		const remote = 'https://open.rocket.chat/file-upload/x/original.png';
		mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
		const { result } = renderMediaHook({ file: { image_url: URL, title_link: remote } });
		await waitFor(() => expect(result.current.status).toBe('downloaded'));
		expect(result.current.url).toBe(remote);
		expect(result.current.fileUri).toBe('file://cache');
	});
});
