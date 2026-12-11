import { act, render, screen } from '@testing-library/react-native';
import { Image as ExpoImage } from 'expo-image';

import Video from '../Attachments/Video';
import { type IAttachment } from '~/definitions/IAttachment';
import { type TDownloadState } from '~/lib/methods/handleMediaDownload';
import { useMediaAutoDownload } from '~/containers/message/hooks/useMediaAutoDownload';
import { loadVideoThumbnail } from '~/lib/methods/videoThumbnail';
import { UploadStatusContext } from '../UploadStatus';

jest.mock('~/lib/methods/handleMediaDownload', () => ({
	LOCAL_DOCUMENT_DIRECTORY: 'file:///documents/'
}));

jest.mock('~/containers/message/hooks/useMediaAutoDownload', () => ({
	useMediaAutoDownload: jest.fn()
}));

jest.mock('~/containers/message/stores/MessageRoomStore', () => ({
	useMessageUser: () => ({ id: 'user', username: 'user' })
}));

jest.mock('~/containers/message/stores/MessageStore', () => ({
	useMessageLongPress: () => undefined,
	useMessageId: () => 'message'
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

const mockUseMediaAutoDownload = useMediaAutoDownload as jest.Mock;
const mockLoadVideoThumbnail = loadVideoThumbnail as jest.Mock;

const LOCAL_VIDEO = 'file:///documents/server/message/video.mp4';
const REMOTE_VIDEO = 'https://open.rocket.chat/file-upload/message/video.mp4';

const renderVideo = ({
	status = 'downloaded',
	isEncrypted = false,
	file = {}
}: {
	status?: TDownloadState;
	isEncrypted?: boolean;
	file?: Partial<IAttachment>;
}) => {
	const currentFile = { video_url: REMOTE_VIDEO, video_type: 'video/mp4', title_link: LOCAL_VIDEO, ...file };
	const localUri = currentFile.title_link?.startsWith('file://') ? currentFile.title_link : null;
	mockUseMediaAutoDownload.mockReturnValue({ status, isEncrypted, currentFile, localUri, url: REMOTE_VIDEO, onPress: jest.fn() });
	return render(<Video file={currentFile} />);
};

describe('Video attachment thumbnail', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('shows a frame of a downloaded local video', async () => {
		const { UNSAFE_queryByType } = renderVideo({});
		await act(() => Promise.resolve());

		expect(mockLoadVideoThumbnail).toHaveBeenCalledWith(LOCAL_VIDEO, expect.any(Function));
		expect(UNSAFE_queryByType(ExpoImage)?.props.source).toEqual({ uri: `${LOCAL_VIDEO}.thumbnail.jpg` });
	});

	it.each<[string, Parameters<typeof renderVideo>[0]]>([
		['not downloaded', { status: 'to-download' }],
		['downloading', { status: 'loading' }],
		['still encrypted', { isEncrypted: true }],
		['a remote file', { file: { title_link: REMOTE_VIDEO } }],
		['an unsupported format', { file: { video_type: 'video/webm' } }]
	])('keeps the placeholder when the video is %s', async (_, options) => {
		const { UNSAFE_queryByType } = renderVideo(options);
		await act(() => Promise.resolve());

		expect(mockLoadVideoThumbnail).not.toHaveBeenCalled();
		expect(UNSAFE_queryByType(ExpoImage)).toBeNull();
	});

	it('shows the upload progress and its cancel button over the frame of a video being uploaded', async () => {
		mockUseMediaAutoDownload.mockReturnValue({
			status: 'downloaded',
			isEncrypted: false,
			currentFile: { video_url: LOCAL_VIDEO, video_type: 'video/mp4' },
			localUri: LOCAL_VIDEO,
			url: LOCAL_VIDEO,
			onPress: jest.fn()
		});
		const onCancel = jest.fn();
		render(
			<UploadStatusContext value={{ progress: 40, error: false, onCancel, onRetry: jest.fn() }}>
				<Video file={{ video_url: LOCAL_VIDEO, video_type: 'video/mp4' }} />
			</UploadStatusContext>
		);
		await act(() => Promise.resolve());

		expect(screen.getByTestId('upload-status-progress')).toBeTruthy();
		expect(screen.getByTestId('upload-status-cancel')).toBeTruthy();
	});
});
