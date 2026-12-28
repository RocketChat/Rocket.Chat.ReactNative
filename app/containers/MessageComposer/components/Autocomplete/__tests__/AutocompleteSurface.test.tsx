import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import { AutocompleteSurface } from '../AutocompleteSurface';
import { themes } from '~/lib/constants/colors';

let mockHasLiquidGlass = false;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);
jest.mock('~/theme', () => ({
	useTheme: () => ({ theme: 'dark', colors: jest.requireActual('~/lib/constants/colors').themes.light })
}));

const renderSurface = () =>
	render(
		<AutocompleteSurface positionStyle={{ bottom: 80 }}>
			<Text>@all</Text>
		</AutocompleteSurface>
	);

const queryGlass = () => screen.UNSAFE_queryAllByProps({ glassEffectStyle: 'regular' })[0];

describe('AutocompleteSurface', () => {
	it('keeps the shadowed popup without Liquid Glass', () => {
		mockHasLiquidGlass = false;
		renderSurface();
		expect(queryGlass()).toBeUndefined();
		expect(screen.root).toHaveStyle({
			position: 'absolute',
			bottom: 80,
			backgroundColor: themes.light.surfaceNeutral,
			elevation: 4
		});
	});

	it('floats the suggestions on a glass card in the app theme with Liquid Glass', () => {
		mockHasLiquidGlass = true;
		renderSurface();
		expect(screen.root).toHaveStyle({ position: 'absolute', bottom: 80, left: 8, right: 8 });
		expect(screen.root).not.toHaveStyle({ backgroundColor: themes.light.surfaceNeutral });
		expect(queryGlass().props.colorScheme).toBe('dark');
		expect(screen.getByText('@all')).toBeOnTheScreen();
	});
});
