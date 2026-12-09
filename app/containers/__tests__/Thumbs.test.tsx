import { Image } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import Thumbs from '../Thumbs';
import { type IShareAttachment } from '~/definitions/IAttachment';
import { getCachedVideoThumbnail, loadVideoThumbnail } from '~/lib/methods/videoThumbnail';

jest.mock('~/lib/methods/videoThumbnail', () => ({
	getCachedVideoThumbnail: jest.fn(() => null),
	loadVideoThumbnail: jest.fn(() => Promise.resolve()),
	subscribeToVideoThumbnails: jest.fn(() => () => {})
}));

const VIDEO_PATH = 'file:///cache/picked/clip.mp4';
const FRAME_PATH = `${VIDEO_PATH}.thumbnail.jpg`;

const attachmentWith = (attachment: Partial<IShareAttachment>): IShareAttachment => ({
	filename: 'clip.mp4',
	description: '',
	size: 1,
	path: VIDEO_PATH,
	canUpload: true,
	...attachment
});

const renderThumbs = (attachment: IShareAttachment) =>
	render(<Thumbs attachments={[attachment]} onPress={jest.fn()} onRemove={jest.fn()} getTestID={() => 'thumb'} />);

const shownImageUris = () => screen.UNSAFE_queryAllByType(Image).map(image => image.props.source?.uri);

describe('Thumbs', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		jest.mocked(getCachedVideoThumbnail).mockReturnValue(null);
	});

	it('shows the frame of a picked video and asks for it ahead of messages off screen', () => {
		jest.mocked(getCachedVideoThumbnail).mockReturnValue(FRAME_PATH);

		renderThumbs(attachmentWith({ mime: 'video/mp4' }));

		expect(shownImageUris()).toEqual([FRAME_PATH]);
		const isOnScreen = jest.mocked(loadVideoThumbnail).mock.calls[0][1] as () => boolean;
		expect(jest.mocked(loadVideoThumbnail).mock.calls[0][0]).toBe(VIDEO_PATH);
		expect(isOnScreen()).toBe(true);
	});

	it('asks for the frame of a picked video given as a bare path by its file URI', () => {
		renderThumbs(attachmentWith({ mime: 'video/mp4', path: '/cache/picked/clip.mp4' }));

		expect(loadVideoThumbnail).toHaveBeenCalledWith(VIDEO_PATH, expect.any(Function));
	});

	it('shows the video icon until the frame is ready', () => {
		renderThumbs(attachmentWith({ mime: 'video/mp4' }));

		expect(shownImageUris()).toEqual([]);
	});

	it('asks for the frame of an m4v video picked from Files', () => {
		renderThumbs(attachmentWith({ mime: 'video/x-m4v', path: 'file:///tmp/Inbox/clip.m4v' }));

		expect(loadVideoThumbnail).toHaveBeenCalledWith('file:///tmp/Inbox/clip.m4v', expect.any(Function));
	});

	it('extracts no frame from a video type the app cannot play', () => {
		renderThumbs(attachmentWith({ mime: 'video/webm' }));

		expect(loadVideoThumbnail).not.toHaveBeenCalled();
	});

	it('shows a picked image itself without extracting a frame', () => {
		renderThumbs(attachmentWith({ mime: 'image/png', path: 'file:///cache/picked/photo.png' }));

		expect(shownImageUris()).toEqual(['file:///cache/picked/photo.png']);
		expect(loadVideoThumbnail).not.toHaveBeenCalled();
	});
});
