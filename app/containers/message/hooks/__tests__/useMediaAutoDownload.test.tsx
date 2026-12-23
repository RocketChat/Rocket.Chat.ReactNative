import { type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useMediaAutoDownload } from '../useMediaAutoDownload';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { MessageRoomProvider, type MessageRoomState } from '~/containers/message/stores/MessageRoomStore';
import { mockedStore } from '~/reducers/mockedStore';
import { setUser } from '~/actions/login';
import { selectServerSuccess } from '~/actions/server';
import { type IAttachment } from '~/definitions/IAttachment';
import { type IUserMessage, type TAnyMessageModel } from '~/definitions/IMessage';
import { cancelDownload, downloadMediaFile, getMediaCache, isDownloadActive } from '~/lib/methods/handleMediaDownload';
import { fetchAutoDownloadEnabled } from '~/lib/methods/autoDownloadPreference';
import { isImageBase64 } from '~/lib/methods/isImageBase64';
import { emitter } from '~/lib/methods/helpers/emitter';
import { store } from '~/lib/store/auxStore';
import { Encryption } from '~/lib/encryption';

jest.mock('~/lib/store/auxStore', () => ({
	store: { getState: jest.fn() }
}));

jest.mock('~/lib/methods/handleMediaDownload', () => ({
	downloadMediaFile: jest.fn(),
	getMediaCache: jest.fn(),
	isDownloadActive: jest.fn(),
	cancelDownload: jest.fn()
}));

jest.mock('~/lib/encryption', () => ({
	Encryption: { fileMatchesChecksum: jest.fn() }
}));

jest.mock('~/lib/methods/autoDownloadPreference', () => ({
	fetchAutoDownloadEnabled: jest.fn()
}));

jest.mock('~/lib/methods/isImageBase64', () => ({
	isImageBase64: jest.fn()
}));

// Real mitt behind spies so resumeDownload registrations can be observed and the
// download listener can be driven with emitter.emit.
jest.mock('~/lib/methods/helpers/emitter', () => {
	const mittModule = require('mitt');
	const mitt = mittModule.default || mittModule;
	const instance = mitt();
	return {
		emitter: {
			on: jest.fn((type: string, handler: (uri: string) => void) => instance.on(type, handler)),
			off: jest.fn((type: string, handler: (uri: string) => void) => instance.off(type, handler)),
			emit: (type: string, event: string) => instance.emit(type, event),
			listenerCount: (type: string) => instance.all.get(type)?.length ?? 0
		}
	};
});

const mockDownloadMediaFile = downloadMediaFile as jest.Mock;
const mockGetMediaCache = getMediaCache as jest.Mock;
const mockFileMatchesChecksum = Encryption.fileMatchesChecksum as jest.Mock;
const mockIsDownloadActive = isDownloadActive as jest.Mock;
const mockCancelDownload = cancelDownload as jest.Mock;
const mockFetchAutoDownloadEnabled = fetchAutoDownloadEnabled as jest.Mock;
const mockIsImageBase64 = isImageBase64 as jest.Mock;
const mockEmitterOn = emitter.on as jest.Mock;
const mockGetState = store.getState as jest.Mock;
const listenerCount = (emitter as unknown as { listenerCount: (type: string) => number }).listenerCount;

const URL = 'https://open.rocket.chat/file.png';
const USER = { id: 'user-1', username: 'john', token: 'token' };

mockedStore.dispatch(setUser(USER));
mockedStore.dispatch(selectServerSuccess({ server: 'https://open.rocket.chat', version: '', name: '' }));

const deferred = <T,>() => {
	let resolve: (value: T) => void = () => {};
	let reject: (error: Error) => void = () => {};
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

// Flushes the mount effect's async cache/auto-download chain inside act, used when the
// final status equals the initial 'to-download' so there is no change for waitFor to await.
const flushMount = () =>
	act(async () => {
		await Promise.resolve();
		await Promise.resolve();
		await Promise.resolve();
	});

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

describe('useMediaAutoDownload', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockGetState.mockReturnValue({ settings: { FileUpload_ProtectFiles: false } });
		mockIsImageBase64.mockReturnValue(false);
		mockGetMediaCache.mockResolvedValue({ exists: false });
		mockIsDownloadActive.mockReturnValue(false);
		mockFetchAutoDownloadEnabled.mockReturnValue(false);
		mockDownloadMediaFile.mockResolvedValue('file://downloaded');
	});

	describe('getFileType selection', () => {
		it('resolves an image file to the image auto-download preference', async () => {
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await flushMount();
			expect(mockFetchAutoDownloadEnabled).toHaveBeenCalledWith('imagePreferenceDownload');
			expect(result.current.status).toBe('to-download');
		});

		it('resolves a video file to the video auto-download preference', async () => {
			renderMediaHook({ file: { video_url: '/video' } });
			await flushMount();
			expect(mockFetchAutoDownloadEnabled).toHaveBeenCalledWith('videoPreferenceDownload');
		});

		it('resolves an audio file to the audio auto-download preference', async () => {
			renderMediaHook({ file: { audio_url: '/audio' } });
			await flushMount();
			expect(mockFetchAutoDownloadEnabled).toHaveBeenCalledWith('audioPreferenceDownload');
		});

		it('does not try to auto-download when the file has no media url', async () => {
			renderMediaHook({ file: {} });
			await flushMount();
			expect(mockFetchAutoDownloadEnabled).not.toHaveBeenCalled();
			expect(mockDownloadMediaFile).not.toHaveBeenCalled();
		});
	});

	describe('isEncrypted', () => {
		it('is true when the current file e2e is pending', async () => {
			const { result } = renderMediaHook({ file: { image_url: '/img', e2e: 'pending' } });
			await flushMount();
			expect(result.current.isEncrypted).toBe(true);
		});

		it('is false when the current file e2e is not pending', async () => {
			const { result } = renderMediaHook({ file: { image_url: '/img', e2e: 'done' } });
			await flushMount();
			expect(mockGetMediaCache).toHaveBeenCalled();
			expect(result.current.isEncrypted).toBe(false);
		});
	});

	describe('mount effect', () => {
		it('marks a base64 image as downloaded without hitting the cache', async () => {
			mockIsImageBase64.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(mockGetMediaCache).not.toHaveBeenCalled();
		});

		it('marks the file downloaded and updates title_link when a non-encrypted cache exists', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.currentFile.title_link).toBe('file://cache');
		});

		it('keeps the workspace url after a cache hit, so a video can still be saved from it', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const { result } = renderMediaHook({ file: { video_url: URL, title_link: '/file.png' } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.url).toBe(URL);
		});

		it('keeps the local title_link when the file prop changes back to the remote url', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const { result, rerender } = renderMediaHook({ file: { image_url: '/img', title: 'original.png' } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));

			rerender({ file: { image_url: '/img', title: 'renamed.png', title_link: '/remote' } });

			expect(result.current.currentFile.title).toBe('renamed.png');
			expect(result.current.currentFile.title_link).toBe('file://cache');
		});

		it('resumes an active download by registering the download listener and showing loading', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { image_url: '/file.png' } });
			await waitFor(() => expect(result.current.status).toBe('loading'));
			expect(mockEmitterOn).toHaveBeenCalledWith(`downloadMedia${URL}`, expect.any(Function));
		});
	});

	describe('tryAutoDownload', () => {
		it('downloads when the auto-download preference is enabled', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await waitFor(() => expect(mockDownloadMediaFile).toHaveBeenCalled());
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.currentFile.title_link).toBe('file://downloaded');
		});

		it('downloads when the author is the current user even if auto-download is disabled', async () => {
			renderMediaHook({ file: { image_url: '/img' }, author: { _id: 'user-1' } as IUserMessage });
			await waitFor(() => expect(mockDownloadMediaFile).toHaveBeenCalled());
		});

		it('stays in to-download when auto-download is disabled and the author is someone else', async () => {
			const { result } = renderMediaHook({ file: { image_url: '/img' }, author: { _id: 'other' } as IUserMessage });
			await flushMount();
			expect(mockFetchAutoDownloadEnabled).toHaveBeenCalled();
			expect(mockDownloadMediaFile).not.toHaveBeenCalled();
			expect(result.current.status).toBe('to-download');
		});

		it('returns to to-download when the download fails', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			mockDownloadMediaFile.mockRejectedValue(new Error('boom'));
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await waitFor(() => expect(mockDownloadMediaFile).toHaveBeenCalled());
			await waitFor(() => expect(result.current.status).toBe('to-download'));
		});

		it('retries and succeeds after a previous download failure', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			mockDownloadMediaFile.mockRejectedValueOnce(new Error('boom'));
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await waitFor(() => expect(mockDownloadMediaFile).toHaveBeenCalledTimes(1));
			await waitFor(() => expect(result.current.status).toBe('to-download'));

			await act(async () => result.current.onPress());
			await waitFor(() => expect(mockDownloadMediaFile).toHaveBeenCalledTimes(2));
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
		});
	});

	describe('onPress', () => {
		it('cancels the download and returns to to-download while loading', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { image_url: '/file.png' } });
			await waitFor(() => expect(result.current.status).toBe('loading'));

			act(() => result.current.onPress());
			expect(mockCancelDownload).toHaveBeenCalledWith(URL);
			expect(result.current.status).toBe('to-download');
		});

		it('starts a download when pressed in the to-download state', async () => {
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await flushMount();
			expect(result.current.status).toBe('to-download');
			expect(mockDownloadMediaFile).not.toHaveBeenCalled();

			await act(async () => result.current.onPress());
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(1);
		});

		it('uses a file cached after mount instead of downloading it again', async () => {
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await flushMount();
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });

			await act(async () => result.current.onPress());
			expect(mockDownloadMediaFile).not.toHaveBeenCalled();
			expect(result.current.status).toBe('downloaded');
		});

		it('downloads again on a retry instead of using the file a failed download left behind', async () => {
			mockDownloadMediaFile.mockRejectedValueOnce(new Error('network'));
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await flushMount();
			await act(async () => result.current.onPress());
			expect(result.current.status).toBe('to-download');
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://partial' });

			await act(async () => result.current.onPress());
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(2);
		});

		it('stays loading on a new download when the one cancelled before it fails late', async () => {
			const cancelled = deferred<string>();
			mockDownloadMediaFile.mockReturnValueOnce(cancelled.promise).mockReturnValueOnce(new Promise(() => {}));
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await flushMount();
			await act(async () => result.current.onPress());
			act(() => result.current.onPress());
			expect(result.current.status).toBe('to-download');
			await act(async () => result.current.onPress());
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(2);

			await act(async () => cancelled.reject(new Error('cancelled')));
			expect(result.current.status).toBe('loading');
		});

		it('stays loading on a new download when the one cancelled before it completes late', async () => {
			const cancelled = deferred<string>();
			mockDownloadMediaFile.mockReturnValueOnce(cancelled.promise).mockReturnValueOnce(new Promise(() => {}));
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await flushMount();
			await act(async () => result.current.onPress());
			act(() => result.current.onPress());
			await act(async () => result.current.onPress());
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(2);

			await act(async () => cancelled.resolve('file://old'));
			expect(result.current.status).toBe('loading');
		});

		it('keeps the file locked when a cancelled encrypted download finishes decrypting after a newer one started', async () => {
			const cancelled = deferred<string>();
			mockDownloadMediaFile.mockReturnValueOnce(cancelled.promise).mockReturnValueOnce(new Promise(() => {}));
			const encryption = { key: { k: 'key' }, iv: 'iv' } as IAttachment['encryption'];
			const { result } = renderMediaHook({ file: { image_url: '/img', e2e: 'pending', encryption, hashes: { sha256: 'sha' } } });
			await flushMount();
			await act(async () => result.current.onPress());
			act(() => result.current.onPress());
			await act(async () => result.current.onPress());

			await act(async () => cancelled.resolve('file://old'));
			expect(result.current.status).toBe('loading');
			expect(result.current.isEncrypted).toBe(true);
		});

		it('stays loading on a joined download when its own cancelled download fails late', async () => {
			const cancelled = deferred<string>();
			mockDownloadMediaFile.mockReturnValueOnce(cancelled.promise);
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await flushMount();
			await act(async () => result.current.onPress());
			act(() => result.current.onPress());
			mockIsDownloadActive.mockReturnValue(true);
			await act(async () => result.current.onPress());
			expect(result.current.status).toBe('loading');
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(1);

			await act(async () => cancelled.reject(new Error('cancelled')));
			expect(result.current.status).toBe('loading');
		});

		it('shows a verified copy saved elsewhere after its own encrypted download failed', async () => {
			const encryption = { key: { k: 'key' }, iv: 'iv' } as IAttachment['encryption'];
			mockDownloadMediaFile.mockRejectedValueOnce(new Error('network'));
			const { result } = renderMediaHook({ file: { image_url: URL, e2e: 'pending', encryption, hashes: { sha256: 'sha' } } });
			await flushMount();
			await act(async () => result.current.onPress());
			expect(result.current.status).toBe('to-download');
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			mockFileMatchesChecksum.mockResolvedValue(true);

			await act(async () => result.current.onPress());
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(1);
			expect(result.current.status).toBe('downloaded');
			expect(result.current.isEncrypted).toBe(false);
		});

		it('downloads again on a retry after a download it joined failed', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await waitFor(() => expect(result.current.status).toBe('loading'));
			act(() => emitter.emit(`downloadMedia${result.current.url}`, ''));
			expect(result.current.status).toBe('to-download');
			mockIsDownloadActive.mockReturnValue(false);
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://partial' });

			await act(async () => result.current.onPress());
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(1);
		});

		it('does not take the file of the download a first tap started as cached on a second tap', async () => {
			mockDownloadMediaFile.mockImplementation(() => {
				mockIsDownloadActive.mockReturnValue(true);
				return new Promise(() => {});
			});
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await flushMount();
			mockGetMediaCache.mockResolvedValueOnce({ exists: false }).mockResolvedValue({ exists: true, uri: 'file://partial' });

			act(() => {
				result.current.onPress();
				result.current.onPress();
			});
			await flushMount();
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(1);
			expect(result.current.status).toBe('loading');
		});

		it('keeps one listener when a tap joins a download again after the first one failed', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			const { result, unmount } = renderMediaHook({ file: { image_url: '/file.png' } });
			await waitFor(() => expect(result.current.status).toBe('loading'));

			act(() => emitter.emit(`downloadMedia${URL}`, ''));
			await waitFor(() => expect(result.current.status).toBe('to-download'));
			mockGetMediaCache.mockResolvedValue({ exists: false });
			await act(async () => result.current.onPress());
			expect(result.current.status).toBe('loading');
			expect(listenerCount(`downloadMedia${URL}`)).toBe(1);

			unmount();
			expect(listenerCount(`downloadMedia${URL}`)).toBe(0);
		});

		it('checks the cache once when tapped while the mount check that starts the auto-download is running', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			mockDownloadMediaFile.mockImplementation(() => {
				mockIsDownloadActive.mockReturnValue(true);
				return new Promise(() => {});
			});
			const cache = deferred<{ exists: boolean }>();
			mockGetMediaCache.mockReturnValue(cache.promise);
			const { result } = renderMediaHook({ file: { image_url: '/img' } });

			act(() => result.current.onPress());
			await act(async () => cache.resolve({ exists: false }));
			await flushMount();
			expect(mockGetMediaCache).toHaveBeenCalledTimes(1);
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(1);
			expect(result.current.status).toBe('loading');
		});

		it('keeps a joined encrypted file locked when it has no checksum to decrypt with', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			const encryption = { key: { k: 'key' }, iv: 'iv' } as IAttachment['encryption'];
			const { result } = renderMediaHook({ file: { image_url: '/file.png', e2e: 'pending', encryption } });
			await waitFor(() => expect(result.current.status).toBe('loading'));

			act(() => emitter.emit(`downloadMedia${URL}`, 'file://encrypted'));
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.isEncrypted).toBe(true);
		});

		it('unlocks a joined file with the encryption metadata of the latest render', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			const { result, rerender } = renderMediaHook({ file: { image_url: '/file.png', e2e: 'pending' } });
			await waitFor(() => expect(result.current.status).toBe('loading'));

			const encryption = { key: { k: 'key' }, iv: 'iv' } as IAttachment['encryption'];
			rerender({ file: { image_url: '/file.png', e2e: 'pending', encryption, hashes: { sha256: 'sha' } } });
			act(() => emitter.emit(`downloadMedia${URL}`, 'file://decrypted'));
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.isEncrypted).toBe(false);
		});

		it('does not join a download after unmounting while a tap waited on the cache check', async () => {
			const { result, unmount } = renderMediaHook({ file: { image_url: '/img' } });
			await flushMount();
			const cache = deferred<{ exists: boolean }>();
			mockGetMediaCache.mockReturnValue(cache.promise);
			mockIsDownloadActive.mockReturnValue(true);

			act(() => result.current.onPress());
			unmount();
			await act(async () => cache.resolve({ exists: false }));
			expect(mockEmitterOn).not.toHaveBeenCalled();
		});

		it('opens the attachment when downloaded, unlocked and openable', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const showAttachment = jest.fn();
			const { result } = renderMediaHook({ file: { image_url: '/img' }, showAttachment });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));

			act(() => result.current.onPress());
			expect(showAttachment).toHaveBeenCalledWith(expect.objectContaining({ title_link: 'file://cache' }));
		});

		it('does not open the attachment when there is no showAttachment handler', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));

			act(() => result.current.onPress());
			expect(result.current.status).toBe('downloaded');
		});

		it('unlocks an encrypted file when the download it joined finishes decrypting it', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			const encryption = { key: { k: 'key' }, iv: 'iv' } as IAttachment['encryption'];
			const { result } = renderMediaHook({
				file: { image_url: '/file.png', e2e: 'pending', encryption, hashes: { sha256: 'sha' } }
			});
			await waitFor(() => expect(result.current.status).toBe('loading'));

			act(() => emitter.emit(`downloadMedia${URL}`, 'file://decrypted'));
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.isEncrypted).toBe(false);
			expect(result.current.fileUri).toBe('file://decrypted');
		});

		it('stops loading when the download it joined fails', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { image_url: '/file.png' } });
			await waitFor(() => expect(result.current.status).toBe('loading'));

			act(() => emitter.emit(`downloadMedia${URL}`, ''));
			await waitFor(() => expect(result.current.status).toBe('to-download'));
		});

		it('does not open the attachment while it is still encrypted', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			const showAttachment = jest.fn();
			const { result } = renderMediaHook({ file: { image_url: '/file.png', e2e: 'pending' }, showAttachment });
			await waitFor(() => expect(result.current.status).toBe('loading'));

			act(() => emitter.emit(`downloadMedia${URL}`, 'file://encrypted'));
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.isEncrypted).toBe(true);

			act(() => result.current.onPress());
			expect(showAttachment).not.toHaveBeenCalled();
		});
	});

	describe('fileUri', () => {
		const encryption = { key: { k: 'key' }, iv: 'iv' } as IAttachment['encryption'];

		it('is the decrypted local file once an encrypted file is downloaded', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { image_url: '/img', e2e: 'pending', encryption } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.fileUri).toBe('file://downloaded');
		});

		it('stays on the workspace url while an encrypted file is not downloaded', async () => {
			const { result } = renderMediaHook({ file: { image_url: URL, title_link: '/file-upload/x', e2e: 'pending', encryption } });
			await flushMount();
			expect(result.current.status).toBe('to-download');
			expect(result.current.fileUri).toBe(result.current.url);
		});

		it('shows a cached encrypted file whose checksum matches without downloading it again', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			mockFileMatchesChecksum.mockResolvedValue(true);
			const { result } = renderMediaHook({ file: { image_url: URL, e2e: 'pending', encryption, hashes: { sha256: 'sha' } } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(mockFileMatchesChecksum).toHaveBeenCalledWith('file://cache', 'sha');
			expect(result.current.isEncrypted).toBe(false);
			expect(result.current.fileUri).toBe('file://cache');
			expect(mockDownloadMediaFile).not.toHaveBeenCalled();
		});

		it('downloads again when the cached encrypted file does not match its checksum', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			mockFileMatchesChecksum.mockResolvedValue(false);
			const { result } = renderMediaHook({ file: { image_url: URL, e2e: 'pending', encryption, hashes: { sha256: 'sha' } } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(1);
			expect(result.current.fileUri).toBe('file://downloaded');
		});

		it('treats a cached encrypted file without a checksum as not cached', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const { result } = renderMediaHook({ file: { image_url: URL, e2e: 'pending', encryption } });
			await flushMount();
			expect(mockFileMatchesChecksum).not.toHaveBeenCalled();
			expect(result.current.status).toBe('to-download');
			expect(result.current.isEncrypted).toBe(true);
		});

		it('resumes the running download instead of hashing a cached encrypted file', async () => {
			mockIsDownloadActive.mockReturnValue(true);
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const { result } = renderMediaHook({ file: { image_url: URL, e2e: 'pending', encryption, hashes: { sha256: 'sha' } } });
			await waitFor(() => expect(result.current.status).toBe('loading'));
			expect(mockFileMatchesChecksum).not.toHaveBeenCalled();
			expect(mockDownloadMediaFile).not.toHaveBeenCalled();
		});

		it('checks a cached Files attachment that has encryption metadata but no pending flag', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://partial' });
			mockFileMatchesChecksum.mockResolvedValue(false);
			const { result } = renderMediaHook({ file: { image_url: URL, encryption, hashes: { sha256: 'sha' } } });
			await flushMount();
			expect(mockFileMatchesChecksum).toHaveBeenCalledWith('file://partial', 'sha');
			expect(result.current.status).toBe('to-download');
			expect(result.current.fileUri).toBe(URL);
		});

		it('trusts the cache of an attachment already decrypted in the room', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const { result } = renderMediaHook({ file: { image_url: URL, e2e: 'done', encryption, hashes: { sha256: 'sha' } } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(mockFileMatchesChecksum).not.toHaveBeenCalled();
		});

		it.each([
			['shows the cached file', true, 0],
			['downloads once', false, 1]
		])('on a tap while the cached file is being checked, %s', async (_name, matches, downloads) => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const checksum = deferred<boolean>();
			mockFileMatchesChecksum.mockReturnValue(checksum.promise);
			mockDownloadMediaFile.mockReturnValue(new Promise(() => {}));
			const { result } = renderMediaHook({ file: { image_url: URL, e2e: 'pending', encryption, hashes: { sha256: 'sha' } } });
			await waitFor(() => expect(mockFileMatchesChecksum).toHaveBeenCalled());

			act(() => result.current.onPress());
			expect(mockDownloadMediaFile).not.toHaveBeenCalled();

			await act(async () => checksum.resolve(matches));
			expect(mockDownloadMediaFile).toHaveBeenCalledTimes(downloads);
			expect(result.current.status).toBe(matches ? 'downloaded' : 'loading');
		});

		it('joins a download another message started while a tap waited on the cache check', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const checksum = deferred<boolean>();
			mockFileMatchesChecksum.mockReturnValue(checksum.promise);
			const { result } = renderMediaHook({ file: { image_url: URL, e2e: 'pending', encryption, hashes: { sha256: 'sha' } } });
			await waitFor(() => expect(mockFileMatchesChecksum).toHaveBeenCalled());

			act(() => result.current.onPress());
			mockIsDownloadActive.mockReturnValue(true);
			await act(async () => checksum.resolve(false));

			expect(mockDownloadMediaFile).not.toHaveBeenCalled();
			expect(result.current.status).toBe('loading');
		});

		it('stays on the workspace url when the download returns no local file', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			mockDownloadMediaFile.mockResolvedValue('');
			const { result } = renderMediaHook({ file: { image_url: URL, e2e: 'pending', encryption } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.fileUri).toBe(URL);
		});
	});

	describe('attachment credentials', () => {
		beforeEach(() => {
			mockGetState.mockReturnValue({ settings: { FileUpload_ProtectFiles: true } });
		});

		const getUrl = (file: IAttachment) => renderMediaHook({ file }).result.current.url as string;

		it('adds credentials to a file hosted on the workspace', () => {
			expect(getUrl({ title_link: '/file.png', image_url: URL })).toBe(`${URL}?rc_token=${USER.token}&rc_uid=${USER.id}`);
		});

		it('does not rewrite the credentials already on an untrusted url', () => {
			const attackerUrl = 'https://evil.example/x.png?rc_token=attacker&rc_uid=attacker';
			expect(getUrl({ image_url: attackerUrl })).toBe(attackerUrl);
			expect(getUrl({ title_link: attackerUrl, image_url: URL })).toBe(attackerUrl);
		});

		it.each([
			['plain image_url on attacker host', { image_url: 'https://evil.example/pixel.jpg' }],
			['title_link on attacker host, image_url on the real server', { title_link: 'https://evil.example/x.jpg', image_url: URL }],
			[
				'title_link on attacker host, image_url on a look-alike host',
				{ title_link: 'https://evil.example/x.jpg', image_url: 'https://open.rocket.chat.evil.example/x.png' }
			],
			[
				'title_link on attacker host, image_url with userinfo',
				{ title_link: 'https://evil.example/x.jpg', image_url: 'https://open.rocket.chat@evil.example/x.png' }
			],
			['title_link on attacker host, no image_url', { title_link: 'https://evil.example/x.jpg', image_type: 'image/png' }],
			['video title_link on attacker host', { title_link: 'https://evil.example/v.mp4', video_url: URL }],
			['audio title_link on attacker host', { title_link: 'https://evil.example/a.mp3', audio_url: URL }]
		] as [string, IAttachment][])('does not send credentials for %s', (_name, file) => {
			const url = getUrl(file);
			expect(url).not.toContain('rc_token');
			expect(url).not.toContain('rc_uid');
		});
	});

	describe('NATIVE-2000 url and fileUri', () => {
		const LOCAL = 'file:///documents/server/message/file.png';

		it('AC3: url ignores a stored file:// title_link and falls back to the media url', () => {
			const { result } = renderMediaHook({ file: { image_url: URL, title_link: LOCAL } });
			expect(result.current.url).toBe(URL);
			expect(result.current.url).not.toMatch(/^file:\/\//);
		});

		it('AC3: a legacy file:// title_link is looked up in the cache by the remote url', async () => {
			renderMediaHook({ file: { video_url: URL, title_link: LOCAL } });
			await flushMount();
			expect(mockGetMediaCache).toHaveBeenCalledWith(expect.objectContaining({ urlToCache: URL }));
		});

		it('AC3: a legacy file:// title_link downloads from the remote url', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			renderMediaHook({ file: { video_url: URL, title_link: LOCAL } });
			await waitFor(() => expect(mockDownloadMediaFile).toHaveBeenCalled());
			expect(mockDownloadMediaFile).toHaveBeenCalledWith(expect.objectContaining({ downloadUrl: URL }));
		});

		it('P3: fileUri equals url before anything is downloaded', async () => {
			const { result } = renderMediaHook({ file: { image_url: URL } });
			await flushMount();
			expect(result.current.fileUri).toBe(URL);
		});

		it('AC4: fileUri is the local file after a cache hit while url stays remote', async () => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://cache' });
			const { result } = renderMediaHook({ file: { image_url: URL } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.fileUri).toBe('file://cache');
			expect(result.current.url).toBe(URL);
		});

		it('AC4: fileUri is the local file after a download', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { image_url: URL } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.fileUri).toBe('file://downloaded');
			expect(result.current.url).toBe(URL);
		});

		it('AC4: a base64 image keeps fileUri equal to url', async () => {
			mockIsImageBase64.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { image_url: '/img' } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.fileUri).toBe(result.current.url);
		});

		it('P3: fileUri falls back to url when the download fails', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			mockDownloadMediaFile.mockRejectedValue(new Error('boom'));
			const { result } = renderMediaHook({ file: { image_url: URL } });
			await waitFor(() => expect(mockDownloadMediaFile).toHaveBeenCalled());
			await waitFor(() => expect(result.current.status).toBe('to-download'));
			expect(result.current.fileUri).toBe(result.current.url);
		});

		it('AC4: an encrypted image downloaded and decrypted exposes the decrypted local file, not the remote ciphertext', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			mockDownloadMediaFile.mockResolvedValue('file://decrypted');
			const { result } = renderMediaHook({
				file: {
					image_url: URL,
					e2e: 'pending',
					encryption: { key: {}, iv: 'iv' } as any
				}
			});
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.fileUri).toBe('file://decrypted');
			expect(result.current.fileUri).not.toBe(result.current.url);
			expect(result.current.isEncrypted).toBe(false);
		});

		it('AC5: currentFile.title_link is the local path after a download', async () => {
			mockFetchAutoDownloadEnabled.mockReturnValue(true);
			const { result } = renderMediaHook({ file: { video_url: URL, title_link: '/file-upload/x/v.mp4' } });
			await waitFor(() => expect(result.current.status).toBe('downloaded'));
			expect(result.current.currentFile.title_link).toBe('file://downloaded');
		});
	});

	describe('when the media url changes in place', () => {
		const IMAGE_A = 'https://open.rocket.chat/a.png';
		const IMAGE_B = 'https://open.rocket.chat/b.png';

		beforeEach(() => {
			mockGetMediaCache.mockResolvedValue({ exists: true, uri: 'file://a' });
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

	describe('url from the stored title_link', () => {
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

	it('keeps the workspace url when a retry fails after an earlier download finished late', async () => {
		mockFetchAutoDownloadEnabled.mockReturnValue(true);
		const first = deferred<string>();
		const retry = deferred<string>();
		mockDownloadMediaFile.mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise);
		const { result } = renderMediaHook({ file: { audio_url: '/file-upload/x/a.m4a', audio_type: 'audio/mp4' } });
		await waitFor(() => expect(result.current.status).toBe('loading'));

		act(() => result.current.onPress());
		expect(result.current.status).toBe('to-download');
		await act(async () => result.current.onPress());
		expect(result.current.status).toBe('loading');
		await act(async () => first.resolve('file:///local/a.m4a'));
		await act(async () => retry.reject(new Error('failed')));

		expect(result.current.status).toBe('to-download');
		expect(result.current.fileUri).not.toBe('file:///local/a.m4a');
	});
});
