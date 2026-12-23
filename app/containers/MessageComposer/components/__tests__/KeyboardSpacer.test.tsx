import { Text } from 'react-native';
import { type ReactTestRendererJSON } from 'react-test-renderer';
import { makeMutable, useAnimatedStyle } from 'react-native-reanimated';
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

const KEYBOARD_HEIGHT = 336;
const TOOLBAR_HEIGHT = 48;

const renderSpacer = ({
	pickerOpen = false,
	sharing = false,
	keyboardHeight = HOME_INDICATOR_INSET,
	composerBottom = 20,
	toolbarHeight = 0
} = {}) =>
	render(
		<ComposerProvider roomTitle='room' rid='rid' sharing={sharing}>
			<KeyboardSpacer
				keyboardHeight={makeMutable(keyboardHeight)}
				composerBottom={makeMutable(composerBottom)}
				toolbarHeight={makeMutable(toolbarHeight)}>
				{pickerOpen ? <Text>Emoji picker</Text> : null}
			</KeyboardSpacer>
		</ComposerProvider>
	);

const renderedViews = () => [screen.toJSON()].flat() as ReactTestRendererJSON[];
const pickerHost = () => renderedViews().at(-1);
const spaceTakenFromList = () => {
	const [listBottomStyle] = jest.mocked(useAnimatedStyle).mock.calls.at(-1)!;
	return listBottomStyle();
};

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
		renderSpacer({ pickerOpen: true });
		expect(pickerHost()).toHaveStyle({ position: 'absolute', backgroundColor: themes.light.surfaceLight });
	});

	it('keeps the emoji picker clear of the side safe areas in landscape', () => {
		mockHasLiquidGlass = true;
		jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, right: 59, left: 62, bottom: HOME_INDICATOR_INSET });
		renderSpacer({ pickerOpen: true });
		expect(pickerHost()).toHaveStyle({ left: 0, right: 0, paddingLeft: 62, paddingRight: 59 });
	});

	it('takes no space from the list while the floating composer rests without a toolbar', () => {
		mockHasLiquidGlass = true;
		renderSpacer();
		expect(spaceTakenFromList()).toEqual({ height: 0 });
	});

	it('takes the raised composer and its toolbar from the list while the keyboard is open', () => {
		mockHasLiquidGlass = true;
		renderSpacer({ keyboardHeight: KEYBOARD_HEIGHT, composerBottom: KEYBOARD_HEIGHT, toolbarHeight: TOOLBAR_HEIGHT });
		expect(spaceTakenFromList()).toEqual({ height: KEYBOARD_HEIGHT - 20 + TOOLBAR_HEIGHT });
	});

	it('keeps the space in the layout flow and paints it while sharing', () => {
		mockHasLiquidGlass = true;
		renderSpacer({ sharing: true });
		expect(renderedViews()).toHaveLength(1);
		expect(pickerHost()).not.toHaveStyle({ position: 'absolute' });
		expect(pickerHost()).toHaveStyle({ backgroundColor: themes.light.surfaceLight });
	});
});
