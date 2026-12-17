import { Text, View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Container } from '../Container';
import { ComposerProvider, useFloatingComposerOverlap, useUpdateFloatingComposerHeight } from '../../../ComposerStore';
import { FONT_SCALE_LIMIT, useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';

let mockHasLiquidGlass = false;
jest.mock('~/lib/methods/helpers/deviceInfo', () =>
	Object.defineProperties(
		{ ...jest.requireActual('~/lib/methods/helpers/deviceInfo') },
		{ hasLiquidGlass: { get: () => mockHasLiquidGlass, configurable: true } }
	)
);

const Overlap = () => <Text testID='overlap'>{useFloatingComposerOverlap()}</Text>;

let updateComposerHeight: (height: number) => void = () => {};
const ComposerHeightPublisher = () => {
	updateComposerHeight = useUpdateFloatingComposerHeight();
	return null;
};

const renderRow = ({ hidden = false, mounted = true } = {}) => (
	<ComposerProvider roomTitle='room' rid='rid'>
		<ComposerHeightPublisher />
		{mounted ? <Container hidden={hidden}>{[<View key='mic' testID='mic' style={{ height: 24 }} />]}</Container> : null}
		<Overlap />
	</ComposerProvider>
);

const row = () => screen.getByTestId('mic').parent!.parent!;
const layout = (height: number) =>
	act(() => fireEvent(row(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 400, height } } }));

describe('Toolbar Container', () => {
	it('keeps the glass toolbar row as tall as the send circle while the mic shows', () => {
		mockHasLiquidGlass = true;
		render(renderRow());
		expect(row()).toHaveStyle({ minHeight: 56 });
	});

	it('keeps the solid toolbar row as tall as its bare buttons', () => {
		mockHasLiquidGlass = false;
		render(renderRow());
		expect(row()).toHaveStyle({ minHeight: 48 });
	});

	it('renders no buttons in the collapsed row so they are not exposed beside the unfocused ones', () => {
		render(renderRow({ hidden: true }));
		expect(screen.queryByTestId('mic')).toBeNull();
	});

	it('leaves only the part of the floating composer above the toolbar for the list to clear', () => {
		render(renderRow());
		act(() => updateComposerHeight(104));
		layout(56);
		expect(screen.getByTestId('overlap')).toHaveTextContent('48');
	});

	it('keeps the published overlap when the row unmounts until the composer lays out again', () => {
		render(renderRow());
		act(() => updateComposerHeight(104));
		layout(56);
		screen.rerender(renderRow({ mounted: false }));
		expect(screen.getByTestId('overlap')).toHaveTextContent('48');
		act(() => updateComposerHeight(60));
		expect(screen.getByTestId('overlap')).toHaveTextContent('60');
	});

	it('stops growing the row once the text scale passes the icon scale limit', () => {
		mockHasLiquidGlass = true;
		const largestAccessibilityTextScale = 3.1;
		jest.mocked(useResponsiveLayout).mockReturnValueOnce({
			...jest.mocked(useResponsiveLayout)(),
			fontScale: largestAccessibilityTextScale,
			fontScaleLimited: FONT_SCALE_LIMIT
		});
		render(renderRow());
		expect(row()).toHaveStyle({ minHeight: 24 * FONT_SCALE_LIMIT + 8 + 24 });
	});
});
