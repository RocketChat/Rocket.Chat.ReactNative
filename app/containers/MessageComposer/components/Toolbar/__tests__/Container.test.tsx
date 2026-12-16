import { View } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import { Container } from '../Container';
import { FONT_SCALE_LIMIT, useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';

let mockHasLiquidGlass = false;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);

const renderRow = () => render(<Container>{[<View key='mic' testID='mic' style={{ height: 24 }} />]}</Container>);

describe('Toolbar Container', () => {
	it('keeps the glass toolbar row as tall as the send circle while the mic shows', () => {
		mockHasLiquidGlass = true;
		renderRow();
		expect(screen.toJSON()).toHaveStyle({ minHeight: 56 });
	});

	it('keeps the solid toolbar row as tall as its bare buttons', () => {
		mockHasLiquidGlass = false;
		renderRow();
		expect(screen.toJSON()).toHaveStyle({ minHeight: 48 });
	});

	it('takes the collapsed row out of layout so its buttons are not exposed beside the unfocused ones', () => {
		mockHasLiquidGlass = true;
		render(<Container hidden>{[<View key='mic' testID='mic' style={{ height: 24 }} />]}</Container>);
		expect(screen.toJSON()).toHaveStyle({ display: 'none' });
	});

	it('stops growing the row once the text scale passes the icon scale limit', () => {
		mockHasLiquidGlass = true;
		const largestAccessibilityTextScale = 3.1;
		jest.mocked(useResponsiveLayout).mockReturnValueOnce({
			...jest.mocked(useResponsiveLayout)(),
			fontScale: largestAccessibilityTextScale,
			fontScaleLimited: FONT_SCALE_LIMIT
		});
		renderRow();
		expect(screen.toJSON()).toHaveStyle({ minHeight: 24 * FONT_SCALE_LIMIT + 8 + 24 });
	});
});
