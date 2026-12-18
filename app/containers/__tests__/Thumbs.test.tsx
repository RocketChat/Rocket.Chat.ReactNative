import { act, render, screen } from '@testing-library/react-native';
import { Image } from 'react-native';

import Thumbs from '../Thumbs';
import { type IShareAttachment } from '~/definitions/IAttachment';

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

const attachment = (path: string, mime: string) => ({ path, mime, filename: path, canUpload: true }) as IShareAttachment;

const renderThumbs = (attachments: IShareAttachment[]) =>
	render(
		<Thumbs attachments={attachments} onPress={jest.fn()} onRemove={jest.fn()} getTestID={(_, index) => `thumb-${index}`} />
	);

const imageSources = () => screen.UNSAFE_queryAllByType(Image).map(image => image.props.source);

describe('Thumbs', () => {
	it('shows a frame of a video attachment', async () => {
		renderThumbs([attachment('file:///tmp/clip.mp4', 'video/mp4')]);
		await act(() => Promise.resolve());

		expect(imageSources()).toEqual([{ uri: 'file:///tmp/clip.mp4.thumbnail.jpg' }]);
	});

	it('shows an image attachment as itself and a file as an icon', async () => {
		renderThumbs([attachment('file:///tmp/photo.png', 'image/png'), attachment('file:///tmp/doc.pdf', 'application/pdf')]);
		await act(() => Promise.resolve());

		expect(imageSources()).toEqual([{ uri: 'file:///tmp/photo.png' }]);
	});
});
