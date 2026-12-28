import { act, fireEvent, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactElement } from 'react';

import Video from '../Attachments/Video';
import MessageAudio from '../Attachments/Audio';
import ImageContainer from '../Attachments/Image/Container';
import MessageActionTouchable from '../Touchable/MessageActionTouchable';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { mockedStore } from '~/reducers/mockedStore';
import { setUser } from '~/actions/login';
import { selectServerSuccess } from '~/actions/server';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { downloadMediaFile, getMediaCache, isDownloadActive } from '~/lib/methods/handleMediaDownload';
import { fetchAutoDownloadEnabled } from '~/lib/methods/autoDownloadPreference';
import { fileDownload } from '~/lib/methods/helpers/fileDownload';
import { loadVideoThumbnail } from '~/lib/methods/videoThumbnail';

jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: () => ({ settings: { FileUpload_ProtectFiles: false } }) }
}));

jest.mock('~/lib/methods/handleMediaDownload', () => ({
	LOCAL_DOCUMENT_DIRECTORY: 'file:///documents/',
	downloadMediaFile: jest.fn(),
	getMediaCache: jest.fn(),
	isDownloadActive: jest.fn(),
	cancelDownload: jest.fn()
}));

jest.mock('~/lib/methods/autoDownloadPreference', () => ({
	fetchAutoDownloadEnabled: jest.fn()
}));

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	isIOS: false
}));

jest.mock('~/lib/methods/videoThumbnail', () => {
	const thumbnails = new Map<string, string>();
	const listeners = new Set<() => void>();
	return {
		getCachedVideoThumbnail: (videoUri: string) => thumbnails.get(videoUri) ?? null,
		subscribeToVideoThumbnails: (listener: () => void) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		loadVideoThumbnail: jest.fn((videoUri: string) => {
			thumbnails.set(videoUri, `${videoUri}.thumbnail.jpg`);
			listeners.forEach(listener => listener());
			return Promise.resolve();
		})
	};
});

jest.mock('~/lib/methods/helpers/fileDownload', () => ({ fileDownload: jest.fn() }));

jest.mock('~/containers/markdown', () => () => null);

const mockAudioPlayer = jest.fn((_props: any) => null);
jest.mock('~/containers/AudioPlayer', () => ({
	__esModule: true,
	default: (props: any) => mockAudioPlayer(props)
}));

const mockMessageImage = jest.fn((_props: any) => null);
jest.mock('../Attachments/Image/Image', () => ({
	MessageImage: (props: any) => mockMessageImage(props)
}));

jest.mock('~/lib/hooks/useAltTextSupported', () => ({ useAltTextSupported: () => true }));

mockedStore.dispatch(setUser({ id: 'user-1', username: 'john', token: 'token' }));
mockedStore.dispatch(selectServerSuccess({ server: 'https://open.rocket.chat', version: '', name: '' }));

const wrap = (ui: ReactElement) => (
	<Provider store={mockedStore}>
		<MessageRoomProvider>
			<MessageProvider item={{ id: 'msg-1' } as unknown as TAnyMessageModel}>{ui}</MessageProvider>
		</MessageRoomProvider>
	</Provider>
);

const LOCAL = 'file:///documents/server/msg-1/media.bin';

describe('media components after download keep the stored title_link remote', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		(getMediaCache as jest.Mock).mockResolvedValue({ exists: false });
		(isDownloadActive as jest.Mock).mockReturnValue(false);
		(fetchAutoDownloadEnabled as jest.Mock).mockReturnValue(true);
		(downloadMediaFile as jest.Mock).mockResolvedValue(LOCAL);
	});

	it('Video: thumbnail is extracted from the local file after download although title_link is remote', async () => {
		const file = {
			video_url: '/file-upload/abc/v.mp4',
			video_type: 'video/mp4',
			title_link: '/file-upload/abc/v.mp4'
		};
		render(wrap(<Video file={file} />));
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(downloadMediaFile).toHaveBeenCalledWith(
			expect.objectContaining({ downloadUrl: 'https://open.rocket.chat/file-upload/abc/v.mp4' })
		);
		expect(loadVideoThumbnail).toHaveBeenCalledWith(LOCAL, expect.any(Function));
	});

	it('Video: a cache hit also yields the local thumbnail source', async () => {
		(fetchAutoDownloadEnabled as jest.Mock).mockReturnValue(false);
		(getMediaCache as jest.Mock).mockResolvedValue({ exists: true, uri: LOCAL });
		render(
			wrap(
				<Video file={{ video_url: '/file-upload/abc/v.mp4', video_type: 'video/mp4', title_link: '/file-upload/abc/v.mp4' }} />
			)
		);
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		expect(loadVideoThumbnail).toHaveBeenCalledWith(LOCAL, expect.any(Function));
	});

	it('Video: no thumbnail is extracted from a remote url before the download completes', async () => {
		(fetchAutoDownloadEnabled as jest.Mock).mockReturnValue(false);
		render(
			wrap(
				<Video file={{ video_url: '/file-upload/abc/v.mp4', video_type: 'video/mp4', title_link: '/file-upload/abc/v.mp4' }} />
			)
		);
		await act(async () => {
			await Promise.resolve();
		});
		expect(loadVideoThumbnail).not.toHaveBeenCalled();
	});

	it('Video: unsupported webm on Android with a legacy file:// title_link saves from the remote url', async () => {
		(fetchAutoDownloadEnabled as jest.Mock).mockReturnValue(false);
		(fileDownload as jest.Mock).mockResolvedValue(true);
		const { UNSAFE_getByType } = render(
			wrap(
				<Video
					file={{ video_url: '/file-upload/abc/v.webm', video_type: 'video/webm', title_link: 'file:///documents/old.webm' }}
				/>
			)
		);
		await act(async () => {
			await Promise.resolve();
		});
		await act(async () => {
			fireEvent.press(UNSAFE_getByType(MessageActionTouchable));
		});
		expect(fileDownload).toHaveBeenCalledWith('https://open.rocket.chat/file-upload/abc/v.webm', expect.anything());
	});

	it('Audio: player receives the local file after download', async () => {
		render(wrap(<MessageAudio file={{ audio_url: '/file-upload/abc/a.mp3', title_link: '/file-upload/abc/a.mp3' }} />));
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		const last = mockAudioPlayer.mock.calls[mockAudioPlayer.mock.calls.length - 1][0];
		expect(last.downloadState).toBe('downloaded');
		expect(last.fileUri).toBe(LOCAL);
	});

	it('Audio: before download the player receives the remote url, never a file://', async () => {
		(fetchAutoDownloadEnabled as jest.Mock).mockReturnValue(false);
		render(wrap(<MessageAudio file={{ audio_url: '/file-upload/abc/a.mp3', title_link: 'file:///documents/old.mp3' }} />));
		await act(async () => {
			await Promise.resolve();
		});
		const last = mockAudioPlayer.mock.calls[mockAudioPlayer.mock.calls.length - 1][0];
		expect(last.fileUri).toBe('https://open.rocket.chat/file-upload/abc/a.mp3');
	});

	it('Image: MessageImage receives the local file after download', async () => {
		render(
			wrap(
				<ImageContainer
					file={{ image_url: '/file-upload/abc/p.png', image_type: 'image/png', title_link: '/file-upload/abc/p.png' }}
				/>
			)
		);
		await act(async () => {
			await Promise.resolve();
			await Promise.resolve();
		});
		const last = mockMessageImage.mock.calls[mockMessageImage.mock.calls.length - 1][0];
		expect(last.status).toBe('downloaded');
		expect(last.uri).toBe(LOCAL);
	});

	it('Image: with a legacy file:// title_link and no download, MessageImage never receives a file:// uri', async () => {
		(fetchAutoDownloadEnabled as jest.Mock).mockReturnValue(false);
		render(
			wrap(
				<ImageContainer
					file={{ image_url: '/file-upload/abc/p.png', image_type: 'image/png', title_link: 'file:///documents/old.png' }}
				/>
			)
		);
		await act(async () => {
			await Promise.resolve();
		});
		const last = mockMessageImage.mock.calls[mockMessageImage.mock.calls.length - 1][0];
		expect(last.uri).toBe('https://open.rocket.chat/file-upload/abc/p.png');
	});
});
