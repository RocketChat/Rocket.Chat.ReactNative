import { Text } from 'react-native';
import { type ReactTestRendererJSON } from 'react-test-renderer';
import { makeMutable } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { render, screen } from '@testing-library/react-native';

import { KeyboardSpacer } from '../KeyboardSpacer';
import { ComposerProvider } from '../../ComposerStore';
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

const HOME_INDICATOR_INSET = 34;

const renderSpacer = ({ filled = false, sharing = false } = {}) =>
	render(
		<ComposerProvider roomTitle='room' rid='rid' sharing={sharing}>
			<KeyboardSpacer
				filled={filled}
				keyboardHeight={makeMutable(HOME_INDICATOR_INSET)}
				composerBottom={makeMutable(20)}
				toolbarHeight={makeMutable(0)}>
				<Text>Emoji picker</Text>
			</KeyboardSpacer>
		</ComposerProvider>
	);

const renderedViews = () => [screen.toJSON()].flat() as ReactTestRendererJSON[];
const pickerHost = () => renderedViews().at(-1);

describe('KeyboardSpacer', () => {
	beforeEach(() => {
		jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, right: 0, left: 0, bottom: HOME_INDICATOR_INSET });
	});

	it('paints the space under the solid composer bar in the layout flow', () => {
		mockHasLiquidGlass = false;
		renderSpacer();
		expect(renderedViews()).toHaveLength(1);
		expect(pickerHost()).toHaveStyle({ backgroundColor: themes.light.surfaceLight });
		expect(pickerHost()).not.toHaveStyle({ position: 'absolute' });
	});

	it('overlays the safe area under the floating glass composer so messages show through', () => {
		mockHasLiquidGlass = true;
		renderSpacer();
		expect(renderedViews()).toHaveLength(2);
		expect(pickerHost()).toHaveStyle({ position: 'absolute', bottom: 0, left: 0, right: 0 });
		expect(pickerHost()).not.toHaveStyle({ backgroundColor: themes.light.surfaceLight });
	});

	it('lets scrolls that start in the safe area reach the messages behind the overlay', () => {
		mockHasLiquidGlass = true;
		renderSpacer();
		expect(pickerHost()?.props.pointerEvents).toBe('box-none');
	});

	it('paints the overlay while the emoji picker fills it under the glass composer', () => {
		mockHasLiquidGlass = true;
		renderSpacer({ filled: true });
		expect(pickerHost()).toHaveStyle({ position: 'absolute', backgroundColor: themes.light.surfaceLight });
	});

	it('keeps the space in the layout flow and paints it while sharing', () => {
		mockHasLiquidGlass = true;
		renderSpacer({ sharing: true });
		expect(renderedViews()).toHaveLength(1);
		expect(pickerHost()).not.toHaveStyle({ position: 'absolute' });
		expect(pickerHost()).toHaveStyle({ backgroundColor: themes.light.surfaceLight });
	});
});
