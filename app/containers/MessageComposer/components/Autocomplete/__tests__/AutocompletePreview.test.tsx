import { render, screen } from '@testing-library/react-native';

import { AutocompletePreview } from '../AutocompletePreview';
import { themes } from '~/lib/constants/colors';

let mockHasLiquidGlass = false;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);
jest.mock('~/theme', () => ({
	useTheme: () => ({ theme: 'light', colors: jest.requireActual('~/lib/constants/colors').themes.light })
}));

const renderPreview = () =>
	render(
		<AutocompletePreview
			item={{
				id: 'preview',
				type: '/preview',
				text: 'giphy',
				params: 'cat',
				preview: { id: 'preview', type: 'image', value: 'https://server/cat.gif' }
			}}
			onPress={jest.fn()}
		/>
	);

const queryPreviewWithBackground = () =>
	screen.root.findAll(({ props }) => [props.style].flat().some(style => style?.backgroundColor === themes.light.surfaceLight));

describe('AutocompletePreview', () => {
	it('paints its own background without Liquid Glass', () => {
		mockHasLiquidGlass = false;
		renderPreview();

		expect(queryPreviewWithBackground()).not.toHaveLength(0);
	});

	it('lets the glass card show through with Liquid Glass', () => {
		mockHasLiquidGlass = true;
		renderPreview();

		expect(queryPreviewWithBackground()).toHaveLength(0);
	});
});
