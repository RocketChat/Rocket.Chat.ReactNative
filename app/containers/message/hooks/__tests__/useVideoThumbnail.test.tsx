import { renderHook } from '@testing-library/react-native';

import { isMessageOnScreen } from '~/lib/methods/messagesOnScreen';
import { loadVideoThumbnail } from '~/lib/methods/videoThumbnail';
import { useVideoThumbnail } from '../useVideoThumbnail';

jest.mock('~/lib/methods/messagesOnScreen', () => ({
	isMessageOnScreen: jest.fn(() => true)
}));

jest.mock('~/lib/methods/videoThumbnail', () => ({
	getCachedVideoThumbnail: jest.fn(() => null),
	loadVideoThumbnail: jest.fn(() => Promise.resolve()),
	subscribeToVideoThumbnails: jest.fn(() => () => {})
}));

const VIDEO_URI = 'file:///cache/video.mp4';

const queuedOnScreenCheck = (): (() => boolean) => {
	const { calls } = jest.mocked(loadVideoThumbnail).mock;
	return calls[calls.length - 1][1] as () => boolean;
};

describe('useVideoThumbnail', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('asks whether the message is on screen when its queued extraction is considered', () => {
		renderHook(() => useVideoThumbnail(VIDEO_URI, 'message-1'));

		queuedOnScreenCheck()();

		expect(loadVideoThumbnail).toHaveBeenCalledWith(VIDEO_URI, expect.any(Function));
		expect(isMessageOnScreen).toHaveBeenCalledWith('message-1');
	});

	it('checks the current message id after the upload row becomes the sent message', () => {
		const { rerender } = renderHook(({ messageId }: { messageId: string }) => useVideoThumbnail(VIDEO_URI, messageId), {
			initialProps: { messageId: 'temp-message' }
		});
		const firstOnScreenCheck = queuedOnScreenCheck();

		rerender({ messageId: 'sent-message' });
		firstOnScreenCheck();

		expect(isMessageOnScreen).toHaveBeenLastCalledWith('sent-message');
	});

	it('does not request an extraction without a local video', () => {
		renderHook(() => useVideoThumbnail(null, 'message-1'));

		expect(loadVideoThumbnail).not.toHaveBeenCalled();
	});
});
