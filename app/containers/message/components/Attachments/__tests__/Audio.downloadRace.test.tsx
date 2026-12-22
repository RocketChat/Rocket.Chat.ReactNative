import { Provider } from 'react-redux';
import { act, render, waitFor } from '@testing-library/react-native';

import MessageAudio from '~/containers/message/components/Attachments/Audio';
import { MessageProvider } from '~/containers/message/stores/MessageStore';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import { mockedStore } from '~/reducers/mockedStore';
import { setUser } from '~/actions/login';
import { selectServerSuccess } from '~/actions/server';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import { downloadMediaFile, getMediaCache, isDownloadActive } from '~/lib/methods/handleMediaDownload';
import { fetchAutoDownloadEnabled } from '~/lib/methods/autoDownloadPreference';
import { store } from '~/lib/store/auxStore';

jest.mock('~/lib/store/auxStore', () => ({ store: { getState: jest.fn() } }));
jest.mock('~/lib/methods/handleMediaDownload', () => ({
	downloadMediaFile: jest.fn(),
	getMediaCache: jest.fn(),
	isDownloadActive: jest.fn(),
	cancelDownload: jest.fn()
}));
jest.mock('~/lib/methods/autoDownloadPreference', () => ({ fetchAutoDownloadEnabled: jest.fn() }));
const mockAudioPlayer = jest.fn((_p: { fileUri: string; downloadState: string; onPlayButtonPress: () => void }) => null);
jest.mock('~/containers/AudioPlayer', () => (p: any) => mockAudioPlayer(p));
jest.mock('~/containers/markdown', () => () => null);

const USER = { id: 'user-1', username: 'john', token: 'token' };
mockedStore.dispatch(setUser(USER));
mockedStore.dispatch(selectServerSuccess({ server: 'https://open.rocket.chat', version: '', name: '' }));

const deferred = <T,>() => {
	let resolve!: (v: T) => void;
	let reject!: (e?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

const last = () => mockAudioPlayer.mock.lastCall![0];

it('keeps the workspace url when a retry fails after an earlier download finished late', async () => {
	(store.getState as jest.Mock).mockReturnValue({ settings: {} });
	(getMediaCache as jest.Mock).mockResolvedValue({ exists: false });
	(isDownloadActive as jest.Mock).mockReturnValue(false);
	(fetchAutoDownloadEnabled as jest.Mock).mockReturnValue(true);
	const d1 = deferred<string>();
	const d2 = deferred<string>();
	(downloadMediaFile as jest.Mock).mockReturnValueOnce(d1.promise).mockReturnValueOnce(d2.promise);

	const item = { id: 'msg-1' } as unknown as TAnyMessageModel;
	render(
		<Provider store={mockedStore}>
			<MessageRoomProvider>
				<MessageProvider item={item}>
					<MessageAudio file={{ audio_url: '/file-upload/x/a.m4a', audio_type: 'audio/mp4' }} />
				</MessageProvider>
			</MessageRoomProvider>
		</Provider>
	);
	await waitFor(() => expect(last().downloadState).toBe('loading'));
	act(() => last().onPlayButtonPress());
	expect(last().downloadState).toBe('to-download');
	await act(async () => last().onPlayButtonPress());
	expect(last().downloadState).toBe('loading');
	await act(async () => d1.resolve('file:///local/a.m4a'));
	await act(async () => d2.reject());

	const { fileUri, downloadState } = last();
	expect(downloadState).toBe('to-download');
	expect(fileUri).not.toBe('file:///local/a.m4a');
});
