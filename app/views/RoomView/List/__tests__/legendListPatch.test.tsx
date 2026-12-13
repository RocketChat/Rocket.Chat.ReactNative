import { createRef } from 'react';
import { Platform, Text, View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { LegendList, type LegendListRef } from '@legendapp/list/react-native';

const ROW_COUNT = 40;
const ROW_HEIGHT = 100;
const SHRUNK_ROW_HEIGHT = 50;
const VIEWPORT_HEIGHT = 600;
const WIDTH = 400;
const SCROLLED_OFFSET = 2000;
const ROW_ABOVE_VIEWPORT = 'row-18';

const rows = Array.from({ length: ROW_COUNT }, (_, index) => ({ id: `row-${index}` }));

const layoutEvent = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: WIDTH, height } } });

const scrollEvent = (offset: number) => ({
	nativeEvent: {
		contentOffset: { x: 0, y: offset },
		contentSize: { width: WIDTH, height: ROW_COUNT * ROW_HEIGHT },
		layoutMeasurement: { width: WIDTH, height: VIEWPORT_HEIGHT }
	}
});

const measuredContainerOf = (rowId: string) => {
	let node = screen.getByTestId(rowId).parent;
	while (node && !node.props.onLayout) {
		node = node.parent;
	}
	if (!node) {
		throw new Error(`no measured container for ${rowId}`);
	}
	return node;
};

const measureRow = (rowId: string, height: number) => {
	act(() => {
		fireEvent(measuredContainerOf(rowId), 'layout', layoutEvent(height));
	});
};

const scrollTo = (offset: number) => {
	act(() => {
		fireEvent.scroll(screen.getByTestId('room-view-messages'), scrollEvent(offset));
	});
};

const renderPatchedLegendList = () => {
	const listRef = createRef<LegendListRef>();
	render(
		<LegendList
			ref={listRef}
			testID='room-view-messages'
			data={rows}
			keyExtractor={row => row.id}
			renderItem={({ item }) => (
				<View testID={item.id}>
					<Text>{item.id}</Text>
				</View>
			)}
			estimatedItemSize={ROW_HEIGHT}
			alignItemsAtEnd
			maintainScrollAtEnd
			maintainVisibleContentPosition
			recycleItems={false}
			drawDistance={500}
		/>
	);
	act(() => {
		fireEvent(screen.getByTestId('room-view-messages'), 'layout', layoutEvent(VIEWPORT_HEIGHT));
		jest.runOnlyPendingTimers();
	});
	scrollTo(SCROLLED_OFFSET);
	act(() => jest.runOnlyPendingTimers());
	screen.queryAllByText(/^row-/).forEach(row => measureRow(String(row.props.children), ROW_HEIGHT));
	act(() => jest.runOnlyPendingTimers());
	return () => listRef.current!.getState().scroll;
};

describe('LegendList patch: opening at the end', () => {
	afterEach(() => {
		jest.restoreAllMocks();
	});

	const initialOffset = (platform: 'android' | 'ios') => {
		jest.replaceProperty(Platform, 'OS', platform);
		render(
			<LegendList
				testID='room-view-messages'
				data={rows}
				renderItem={({ item }) => <Text>{item.id}</Text>}
				estimatedItemSize={ROW_HEIGHT}
				initialScrollAtEnd
				showImmediately
			/>
		);
		return screen.getByTestId('room-view-messages').props.contentOffset;
	};

	it('leaves Android positioning to the measured scroll', () => {
		expect(initialOffset('android')).toBeUndefined();
	});

	it('keeps the native starting offset on iOS', () => {
		expect(initialOffset('ios').y).toBeGreaterThan(0);
	});
});

describe('LegendList patch: scroll position after a row above the screen shrinks', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('ignores a scroll event that reports the offset from before the shrink', () => {
		const currentScroll = renderPatchedLegendList();

		measureRow(ROW_ABOVE_VIEWPORT, SHRUNK_ROW_HEIGHT);
		const correctedScroll = currentScroll();
		scrollTo(SCROLLED_OFFSET);

		expect(correctedScroll).toBeLessThan(SCROLLED_OFFSET);
		expect(currentScroll()).toBe(correctedScroll);
	});

	it.each(['scrollBeginDrag', 'momentumScrollBegin'])('follows user movement during a correction after %s', event => {
		const currentScroll = renderPatchedLegendList();
		const userOffset = SCROLLED_OFFSET + ROW_HEIGHT;

		measureRow(ROW_ABOVE_VIEWPORT, SHRUNK_ROW_HEIGHT);
		fireEvent(screen.getByTestId('room-view-messages'), event, scrollEvent(currentScroll()));
		scrollTo(userOffset);

		expect(currentScroll()).toBe(userOffset);
	});

	it('follows scroll events again once the correction has settled', () => {
		const currentScroll = renderPatchedLegendList();

		measureRow(ROW_ABOVE_VIEWPORT, SHRUNK_ROW_HEIGHT);
		act(() => jest.advanceTimersByTime(200));
		scrollTo(SCROLLED_OFFSET);

		expect(currentScroll()).toBe(SCROLLED_OFFSET);
	});
});
