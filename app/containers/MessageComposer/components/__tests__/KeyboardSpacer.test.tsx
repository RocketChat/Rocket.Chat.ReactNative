import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import { KeyboardSpacer } from '../KeyboardSpacer';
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

const renderSpacer = (filled: boolean) =>
	render(
		<KeyboardSpacer filled={filled} heightStyle={{ height: 34 }}>
			<Text>Emoji picker</Text>
		</KeyboardSpacer>
	);

const spacer = () => screen.root;

describe('KeyboardSpacer', () => {
	it('paints the space under the solid composer bar', () => {
		mockHasLiquidGlass = false;
		renderSpacer(false);
		expect(spacer()).toHaveStyle({ height: 34, backgroundColor: themes.light.surfaceLight });
	});

	it('leaves the space under the floating glass composer clear', () => {
		mockHasLiquidGlass = true;
		renderSpacer(false);
		expect(spacer()).toHaveStyle({ height: 34 });
		expect(spacer()).not.toHaveStyle({ backgroundColor: themes.light.surfaceLight });
	});

	it('paints the space while the emoji picker fills it under the glass composer', () => {
		mockHasLiquidGlass = true;
		renderSpacer(true);
		expect(spacer()).toHaveStyle({ backgroundColor: themes.light.surfaceLight });
	});
});
