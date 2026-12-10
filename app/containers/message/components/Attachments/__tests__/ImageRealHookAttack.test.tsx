import { act, render, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import ImageContainer from '../Image/Container';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { mockedStore } from '~/reducers/mockedStore';
import { setUser } from '~/actions/login';
import { selectServerSuccess } from '~/actions/server';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { downloadMediaFile, getMediaCache, isDownloadActive } from '~/lib/methods/handleMediaDownload';
import { fetchAutoDownloadEnabled } from '~/lib/methods/autoDownloadPreference';
import { isImageBase64 } from '~/lib/methods/isImageBase64';
import { store } from '~/lib/store/auxStore';

const LOCAL_FILE = 'file:///documents/open.rocket.chat/msg/img.png';
const mockMessageImage = jest.fn((_props: { uri: string; status: string; encrypted?: boolean }) => null);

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
jest.mock('~/containers/message/components/Attachments/Image/Image', () => ({
	MessageImage: (props: { uri: string; status: string; encrypted?: boolean }) => mockMessageImage(props)
}));
jest.mock('~/containers/markdown', () => () => null);
jest.mock('~/lib/hooks/useAltTextSupported', () => ({
	useAltTextSupported: () => false
}));

const mockDownloadMediaFile = downloadMediaFile as jest.Mock;
const mockGetMediaCache = getMediaCache as jest.Mock;
const mockIsDownloadActive = isDownloadActive as jest.Mock;
const mockFetchAutoDownloadEnabled = fetchAutoDownloadEnabled as jest.Mock;
const mockIsImageBase64 = isImageBase64 as jest.Mock;

mockedStore.dispatch(setUser({ id: 'user-1', username: 'john', token: 'token' }));
mockedStore.dispatch(selectServerSuccess({ server: 'https://open.rocket.chat', version: '', name: '' }));

const lastProps = () => mockMessageImage.mock.lastCall?.[0];

const renderImage = (file: any) =>
	render(
		<Provider store={mockedStore}>
			<MessageRoomProvider>
				<MessageProvider item={{ id: 'msg-1' } as unknown as TAnyMessageModel}>
					<ImageContainer file={file} showAttachment={jest.fn()} />
				</MessageProvider>
			</MessageRoomProvider>
		</Provider>
	);

describe('ImageContainer with the real useMediaAutoDownload', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		(store.getState as jest.Mock).mockReturnValue({ settings: { FileUpload_ProtectFiles: false } });
		mockIsImageBase64.mockReturnValue(false);
		mockGetMediaCache.mockResolvedValue({ exists: false });
		mockIsDownloadActive.mockReturnValue(false);
		mockFetchAutoDownloadEnabled.mockReturnValue(true);
		mockDownloadMediaFile.mockResolvedValue(LOCAL_FILE);
	});

	it('Pinned/Starred encrypted image: after auto-download shows the local decrypted file, not encrypted', async () => {
		renderImage({
			title_link: '/file-upload/abc/img.png',
			image_url: '/file-upload/abc/img.png',
			image_type: 'image/png',
			e2e: 'pending',
			encryption: { key: { k: 'x' }, iv: 'iv' }
		});

		await waitFor(() => expect(lastProps()?.status).toBe('downloaded'));
		expect(lastProps()).toEqual(expect.objectContaining({ uri: LOCAL_FILE, encrypted: false }));
	});

	it('Files encrypted image (image_url only, no title_link): after auto-download shows the local file', async () => {
		renderImage({
			image_url: '/file-upload/abc/img.png',
			image_type: 'image/png',
			e2e: 'pending',
			encryption: { key: { k: 'x' }, iv: 'iv' }
		});

		await waitFor(() => expect(lastProps()?.status).toBe('downloaded'));
		expect(lastProps()).toEqual(expect.objectContaining({ uri: LOCAL_FILE, encrypted: false }));
	});

	it('non-encrypted cache hit shows the cached local uri', async () => {
		mockGetMediaCache.mockResolvedValue({ exists: true, uri: LOCAL_FILE });
		renderImage({ title_link: '/file-upload/abc/img.png', image_url: '/file-upload/abc/img.png', image_type: 'image/png' });

		await waitFor(() => expect(lastProps()?.status).toBe('downloaded'));
		expect(lastProps()?.uri).toBe(LOCAL_FILE);
		expect(mockDownloadMediaFile).not.toHaveBeenCalled();
	});

	it('auto-download disabled: stays on the remote url while to-download', async () => {
		mockFetchAutoDownloadEnabled.mockReturnValue(false);
		renderImage({ title_link: '/file-upload/abc/img.png', image_url: '/file-upload/abc/img.png', image_type: 'image/png' });

		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(lastProps()?.status).toBe('to-download');
		expect(lastProps()?.uri).toMatch(/^https:\/\/open\.rocket\.chat\/file-upload\/abc\/img\.png/);
	});

	it('failed download goes back to to-download with the remote url', async () => {
		mockDownloadMediaFile.mockRejectedValue(new Error('network'));
		renderImage({ image_url: '/file-upload/abc/img.png', image_type: 'image/png' });

		await waitFor(() => expect(mockDownloadMediaFile).toHaveBeenCalled());
		await waitFor(() => expect(lastProps()?.status).toBe('to-download'));
		expect(lastProps()?.uri).toMatch(/^https:\/\/open\.rocket\.chat\/file-upload\/abc\/img\.png/);
	});

	it('base64 image (cache_hit without title_link) shows the base64 data url', async () => {
		const base64 = 'data:image/png;base64,iVBORw0KGgo=';
		mockIsImageBase64.mockReturnValue(true);
		renderImage({ image_url: base64, image_type: 'image/png' });

		await waitFor(() => expect(lastProps()?.status).toBe('downloaded'));
		expect(lastProps()?.uri).toBe(base64);
	});

	it('base64 image whose attachment carries an empty title_link still shows the base64 data url', async () => {
		const base64 = 'data:image/png;base64,iVBORw0KGgo=';
		mockIsImageBase64.mockReturnValue(true);
		renderImage({ title_link: '', image_url: base64, image_type: 'image/png' });

		await waitFor(() => expect(lastProps()?.status).toBe('downloaded'));
		expect(lastProps()?.uri).toBe(base64);
	});
});
