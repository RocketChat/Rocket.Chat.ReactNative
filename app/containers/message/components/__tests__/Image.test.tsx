import { render, screen, waitFor } from '@testing-library/react-native';
import { Image as ExpoImage } from 'expo-image';

import { MessageImage } from '../Attachments/Image/Image';

jest.mock('~/lib/methods/userPreferences', () => ({
	useUserPreferences: jest.fn(() => [true, jest.fn()])
}));

const renderMessageImage = () =>
	render(<MessageImage uri='https://open.rocket.chat/image.png' status='downloaded' encrypted={false} />);

describe('MessageImage', () => {
	it.each([
		[800, 400, 2, 'contain'],
		[480, 81, 480 / 81, 'contain'],
		[400, 800, 1, 'cover']
	])('reserves the same space before and after downloading a %i × %i image', (width, height, aspectRatio, contentFit) => {
		const attachment = (status: 'loading' | 'downloaded') => (
			<MessageImage
				uri='https://open.rocket.chat/image.png'
				status={status}
				encrypted={false}
				dimensions={{ width, height }}
				imagePreview='preview'
				imageType='image/png'
			/>
		);
		jest.mocked(ExpoImage.loadAsync).mockClear();
		const { UNSAFE_getByType, rerender } = render(attachment('loading'));
		const frame = { aspectRatio, maxHeight: height, maxWidth: '100%' };
		expect(screen.root).toHaveStyle(frame);
		rerender(attachment('downloaded'));
		expect(screen.root).toHaveStyle(frame);
		expect(UNSAFE_getByType(ExpoImage).props.source.uri).toBe('https://open.rocket.chat/image.png');
		expect(UNSAFE_getByType(ExpoImage).props.contentFit).toBe(contentFit);
		expect(ExpoImage.loadAsync).not.toHaveBeenCalled();
	});

	it('keeps the preview mounted until the native image has decoded the downloaded file', () => {
		const uri = 'https://open.rocket.chat/cached.png';
		const attachment = (status: 'loading' | 'downloaded') => (
			<MessageImage
				uri={uri}
				status={status}
				encrypted={false}
				dimensions={{ width: 640, height: 360 }}
				imagePreview='preview'
				imageType='image/png'
			/>
		);
		const { UNSAFE_getByType, rerender } = render(attachment('loading'));
		const image = UNSAFE_getByType(ExpoImage);
		expect(image.props.placeholder).toEqual({ uri: 'data:image/png;base64,preview' });
		rerender(attachment('downloaded'));
		expect(UNSAFE_getByType(ExpoImage)).toBe(image);
		expect(image.props.placeholder).toEqual({ uri: 'data:image/png;base64,preview' });
		expect(image.props.placeholderContentFit).toBe(image.props.contentFit);
		expect(image.props.source).toEqual({ uri });
		expect(image.props.transition.skipOnCacheHit).toBe('all');
	});

	it('decodes the file when the server reports an invalid height', async () => {
		const uri = 'https://open.rocket.chat/portrait.png';
		const { UNSAFE_getByType } = render(
			<MessageImage uri={uri} status='downloaded' encrypted={false} dimensions={{ width: 400, height: 0 }} />
		);
		await waitFor(() => expect(UNSAFE_getByType(ExpoImage).props.source.uri).toBe(uri));
		expect(ExpoImage.loadAsync).toHaveBeenCalledWith(uri, expect.anything());
	});

	it('does not set accessibility props on the nested image', async () => {
		const { UNSAFE_getByType } = renderMessageImage();

		await waitFor(() => {
			const image = UNSAFE_getByType(ExpoImage);

			expect(image.props.accessibilityLabel).toBeUndefined();
			expect(image.props.accessible).toBeUndefined();
		});
	});
});
