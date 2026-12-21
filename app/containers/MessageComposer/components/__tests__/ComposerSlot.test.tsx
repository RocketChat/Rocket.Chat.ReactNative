import { Text, View } from 'react-native';
import { makeMutable } from 'react-native-reanimated';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ComposerSlot } from '../ComposerSlot';
import { ComposerProvider, useFloatingComposerOverlap } from '../../ComposerStore';

let mockHasLiquidGlass = false;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);

const FloatingHeight = () => <Text testID='floating-height'>{useFloatingComposerOverlap()}</Text>;

const composerHeight = makeMutable(0);
const composerBottom = makeMutable(20);

const renderSlot = ({ sharing = false, mounted = true } = {}) => (
	<ComposerProvider roomTitle='room' rid='rid' sharing={sharing}>
		{mounted ? (
			<ComposerSlot composerHeight={composerHeight} composerBottom={composerBottom}>
				<View testID='composer' />
			</ComposerSlot>
		) : null}
		<FloatingHeight />
	</ComposerProvider>
);

const layoutSlot = (height: number) =>
	act(() => fireEvent(screen.root, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 400, height } } }));

describe('ComposerSlot', () => {
	beforeEach(() => {
		composerHeight.value = 0;
	});

	it('keeps the composer in the layout flow without Liquid Glass', () => {
		mockHasLiquidGlass = false;
		render(renderSlot());
		layoutSlot(64);
		expect(screen.root).not.toHaveStyle({ position: 'absolute' });
		expect(composerHeight.value).toBe(64);
		expect(screen.getByTestId('floating-height')).toHaveTextContent('0');
	});

	it('floats the composer above the keyboard space and publishes its height with Liquid Glass', () => {
		mockHasLiquidGlass = true;
		render(renderSlot());
		layoutSlot(64);
		expect(screen.root).toHaveStyle({ position: 'absolute', left: 0, right: 0 });
		expect(composerHeight.value).toBe(64);
		expect(screen.getByTestId('floating-height')).toHaveTextContent('64');
	});

	it('stacks the floating composer above the keyboard space views rendered after it', () => {
		mockHasLiquidGlass = true;
		render(renderSlot());
		expect(screen.root).toHaveStyle({ zIndex: 1 });
	});

	it('keeps the share view composer in the layout flow with Liquid Glass', () => {
		mockHasLiquidGlass = true;
		render(renderSlot({ sharing: true }));
		layoutSlot(64);
		expect(screen.root).not.toHaveStyle({ position: 'absolute' });
		expect(screen.getByTestId('floating-height')).toHaveTextContent('0');
	});

	it('gives the space back to the list when the composer goes away', () => {
		mockHasLiquidGlass = true;
		render(renderSlot());
		layoutSlot(64);
		screen.rerender(renderSlot({ mounted: false }));
		expect(screen.getByTestId('floating-height')).toHaveTextContent('0');
	});
});
