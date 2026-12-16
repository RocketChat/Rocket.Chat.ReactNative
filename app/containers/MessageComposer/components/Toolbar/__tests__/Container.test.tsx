import { View } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import { Container } from '../Container';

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
});
