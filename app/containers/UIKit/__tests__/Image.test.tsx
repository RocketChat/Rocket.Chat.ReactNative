import { render } from '@testing-library/react-native';

import { Media } from '../Image';
import { type IAttachment } from '~/definitions/IAttachment';

const mockMounts: (string | undefined)[] = [];

jest.mock('~/containers/message/components/Attachments/Image', () => ({
	__esModule: true,
	default: ({ file }: { file: IAttachment }) => {
		require('react').useEffect(() => {
			mockMounts.push(file.image_url);
		}, []);
		return null;
	}
}));

jest.mock('~/lib/navigation/appNavigation', () => ({ __esModule: true, default: { navigate: jest.fn() } }));

describe('UIKit Media', () => {
	beforeEach(() => {
		mockMounts.length = 0;
	});

	it('mounts a fresh image when the block changes its image url', () => {
		const { rerender } = render(<Media element={{ type: 'image', imageUrl: 'https://open.rocket.chat/a.png' }} />);

		rerender(<Media element={{ type: 'image', imageUrl: 'https://open.rocket.chat/b.png' }} />);

		expect(mockMounts).toEqual(['https://open.rocket.chat/a.png', 'https://open.rocket.chat/b.png']);
	});

	it('keeps the same image mounted when the image url does not change', () => {
		const { rerender } = render(<Media element={{ type: 'image', imageUrl: 'https://open.rocket.chat/a.png' }} />);

		rerender(<Media element={{ type: 'image', imageUrl: 'https://open.rocket.chat/a.png', blockId: 'renamed' }} />);

		expect(mockMounts).toEqual(['https://open.rocket.chat/a.png']);
	});
});
