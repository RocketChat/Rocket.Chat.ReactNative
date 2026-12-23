import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import { ComposerSurface } from '../ComposerSurface';
import { themes } from '~/lib/constants/colors';

let mockHasLiquidGlass = false;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);
let mockTheme = 'light';
jest.mock('~/theme', () => ({
	useTheme: () => ({ theme: mockTheme, colors: jest.requireActual('~/lib/constants/colors').themes.light })
}));

const renderSurface = (highlightColor?: string) =>
	render(
		<ComposerSurface testID='message-composer' highlightColor={highlightColor}>
			<Text>Message</Text>
		</ComposerSurface>
	);

const queryGlass = () => screen.UNSAFE_queryAllByProps({ glassEffectStyle: 'regular' })[0];

describe('ComposerSurface', () => {
	describe('without Liquid Glass', () => {
		beforeEach(() => {
			mockHasLiquidGlass = false;
		});

		it('draws a solid bar with a top border', () => {
			renderSurface();
			expect(queryGlass()).toBeUndefined();
			expect(screen.getByTestId('message-composer')).toHaveStyle({
				backgroundColor: themes.light.surfaceLight,
				borderTopWidth: 1,
				borderTopColor: themes.light.strokeLight
			});
		});

		it('fills the bar with the highlight color', () => {
			renderSurface(themes.light.statusBackgroundWarning2);
			expect(screen.getByTestId('message-composer')).toHaveStyle({ backgroundColor: themes.light.statusBackgroundWarning2 });
		});
	});

	describe('with Liquid Glass', () => {
		beforeEach(() => {
			mockHasLiquidGlass = true;
			mockTheme = 'light';
		});

		it('floats the content on a rounded glass card without a top border', () => {
			renderSurface();
			const composer = screen.getByTestId('message-composer');
			expect(composer).not.toHaveStyle({ borderTopWidth: 1 });
			expect(composer).not.toHaveStyle({ backgroundColor: themes.light.surfaceLight });
			expect(queryGlass()).toBeDefined();
			expect(queryGlass().props.tintColor).toBeUndefined();
			expect(screen.getByText('Message')).toBeOnTheScreen();
		});

		it.each([
			['light', 'light'],
			['dark', 'dark'],
			['black', 'dark']
		])('renders %s app theme glass in the %s scheme, whatever the system appearance', (appTheme, scheme) => {
			mockTheme = appTheme;
			renderSurface();
			expect(queryGlass().props.colorScheme).toBe(scheme);
		});

		it('lets scrolls that start in the margin around the card reach the messages behind it', () => {
			renderSurface();
			expect(screen.getByTestId('message-composer').props.pointerEvents).toBe('box-none');
		});

		it('tints the glass with the highlight color', () => {
			renderSurface(themes.light.statusBackgroundWarning2);
			expect(queryGlass().props.tintColor).toBe(themes.light.statusBackgroundWarning2);
		});
	});
});
