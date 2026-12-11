import { render, waitFor } from '@testing-library/react-native';
import { Image as ExpoImage } from 'expo-image';

import { WidthAwareContext } from '../WidthAwareView';
import { MessageImage } from '../Attachments/Image/Image';

jest.mock('~/lib/methods/userPreferences', () => ({
	useUserPreferences: jest.fn(() => [true, jest.fn()])
}));

const renderMessageImage = () =>
	render(
		<WidthAwareContext.Provider value={200}>
			<MessageImage uri='https://open.rocket.chat/image.png' status='downloaded' encrypted={false} />
		</WidthAwareContext.Provider>
	);

describe('MessageImage', () => {
	it('does not set accessibility props on the nested image', async () => {
		const { UNSAFE_getByType } = renderMessageImage();

		await waitFor(() => {
			const image = UNSAFE_getByType(ExpoImage);

			expect(image.props.accessibilityLabel).toBeUndefined();
			expect(image.props.accessible).toBeUndefined();
		});
	});

	it('shows the image on its first render when the message carries its dimensions', () => {
		const { UNSAFE_queryAllByType } = render(
			<WidthAwareContext.Provider value={200}>
				<MessageImage
					uri='file:///documents/server/file-id/image.png'
					status='downloaded'
					encrypted={false}
					knownDimensions={{ width: 400, height: 300 }}
				/>
			</WidthAwareContext.Provider>
		);

		expect(UNSAFE_queryAllByType(ExpoImage)[0].props.style).toEqual({ width: 200, height: 150 });
	});
	it.each([
		['the picked file', { width: 1000, height: 2000 }],
		['the server thumbnail', { width: 180, height: 360 }]
	])('fits a tall image whole in the same box from the size of %s', (_source, knownDimensions) => {
		const { UNSAFE_queryAllByType } = render(
			<WidthAwareContext.Provider value={200}>
				<MessageImage
					uri='file:///documents/server/file-id/image.png'
					status='downloaded'
					encrypted={false}
					knownDimensions={knownDimensions}
				/>
			</WidthAwareContext.Provider>
		);

		expect(UNSAFE_queryAllByType(ExpoImage)[0].props.style).toEqual({ width: 100, height: 200 });
	});

	it('resizes when the dimensions the message carries change', () => {
		const renderWithDimensions = (knownDimensions: { width: number; height: number }) => (
			<WidthAwareContext.Provider value={200}>
				<MessageImage
					uri='file:///documents/server/file-id/image.png'
					status='downloaded'
					encrypted={false}
					knownDimensions={knownDimensions}
				/>
			</WidthAwareContext.Provider>
		);
		const { UNSAFE_queryAllByType, rerender } = render(renderWithDimensions({ width: 400, height: 300 }));

		rerender(renderWithDimensions({ width: 400, height: 400 }));

		expect(UNSAFE_queryAllByType(ExpoImage)[0].props.style).toEqual({ width: 200, height: 200 });
	});

	it('keeps the size it showed while the message that replaces it is still being measured', () => {
		const loadAsync = jest.spyOn(ExpoImage, 'loadAsync').mockReturnValue(new Promise(() => {}));
		const renderWithDimensions = (knownDimensions?: { width: number; height: number }) => (
			<WidthAwareContext.Provider value={200}>
				<MessageImage
					uri='file:///documents/server/file-id/image.png'
					status='downloaded'
					encrypted={false}
					knownDimensions={knownDimensions}
				/>
			</WidthAwareContext.Provider>
		);
		const { UNSAFE_queryAllByType, rerender } = render(renderWithDimensions({ width: 400, height: 300 }));

		rerender(renderWithDimensions());

		expect(UNSAFE_queryAllByType(ExpoImage)[0].props.style).toEqual({ width: 200, height: 150 });
		loadAsync.mockRestore();
	});

	it('does not decode the file to measure it when the message carries its dimensions', () => {
		const loadAsync = jest.spyOn(ExpoImage, 'loadAsync');
		render(
			<WidthAwareContext.Provider value={200}>
				<MessageImage
					uri='file:///documents/server/file-id/image.png'
					status='downloaded'
					encrypted={false}
					knownDimensions={{ width: 400, height: 300 }}
				/>
			</WidthAwareContext.Provider>
		);

		expect(loadAsync).not.toHaveBeenCalledWith('file:///documents/server/file-id/image.png', expect.anything());
		loadAsync.mockRestore();
	});
});
