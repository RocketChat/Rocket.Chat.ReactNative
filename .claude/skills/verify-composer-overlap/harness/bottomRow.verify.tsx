import { createRef } from 'react';
import { Platform, Text, View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { type LegendListRef } from '@legendapp/list/react-native';

import { type ComposerStore, ComposerProvider, useComposerStoreApi } from '~/containers/MessageComposer/ComposerStore';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import List from '~/views/RoomView/List/components/List';

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	isIOS: true,
	isAndroid: false,
	hasLiquidGlass: true
}));
jest.mock('@legendapp/list/reanimated', () => ({ AnimatedLegendList: require('@legendapp/list/react-native').LegendList }));
jest.mock('~modules/room-list-anchor', () => {
	const { View: HostView } = require('react-native');
	return { RoomListAnchor: (props: object) => <HostView {...props} testID='room-list-anchor' /> };
});
jest.mock('~/containers/Separator/FloatingDateSeparator', () => () => null);
jest.mock('~/views/RoomView/List/components/NavBottomFAB', () => () => null);
jest.mock('~/views/RoomView/List/components/StatusBarScrollToTop', () => ({ StatusBarScrollToTop: () => null }));

const ROW = 80;
const ROWS = 60;
const LIST_PADDING = 10;
const WIDTH = 390;
const VIEWPORT = 700;
const OVERLAP = 64;
const FRAME = 24;
const FRAME_MS = 17;

const rowsUpTo = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `row-${index}` })) as TAnyMessageModel[];
const layoutOf = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: WIDTH, height } } });

type NativeEvent =
	| { kind: 'scroll'; offset: number; content: number; viewport: number }
	| { kind: 'viewport' | 'content' | 'footer'; height: number };

const flattened = (style: any): any => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const ancestorWithLayout = (node: any) => {
	let ancestor = node.parent;
	while (ancestor && !ancestor.props.onLayout) ancestor = ancestor.parent;
	return ancestor;
};
const list = () => screen.getByTestId('room-view-messages');
const anchor = () => screen.getByTestId('room-list-anchor').props as { enabled: boolean; coveredHeight: number };

const openRoom = async () => {
	const listRef = createRef<LegendListRef>() as any;
	let store!: ComposerStore;
	const StoreReader = () => {
		store = useComposerStoreApi();
		return null;
	};
	const native = { rows: ROWS, offset: 0, viewport: VIEWPORT, cover: 0, events: [] as NativeEvent[], commands: [] as number[] };
	const content = () => native.rows * ROW + LIST_PADDING + native.cover;
	const maxOffset = () => Math.max(0, content() - native.viewport);
	const emitScroll = () =>
		native.events.push({ kind: 'scroll', offset: native.offset, content: content(), viewport: native.viewport });
	const scrollEvent = (event: { offset: number; content: number; viewport: number }) => ({
		nativeEvent: {
			contentOffset: { x: 0, y: event.offset },
			contentSize: { width: WIDTH, height: event.content },
			layoutMeasurement: { width: WIDTH, height: event.viewport }
		}
	});
	const footer = () =>
		screen
			.UNSAFE_getAllByType(View)
			.find(node => node.props.onLayout && Object.keys(flattened(node.props.style)).join() === 'height')!;

	const deliverEvents = () => {
		for (const event of native.events.splice(0)) {
			act(() => {
				if (event.kind === 'scroll') {
					fireEvent.scroll(list(), scrollEvent(event));
				} else if (event.kind === 'viewport') {
					fireEvent(list(), 'layout', layoutOf(event.height));
				} else if (event.kind === 'content') {
					fireEvent(list(), 'contentSizeChange', WIDTH, event.height);
				} else {
					ancestorWithLayout(footer()).props.onLayout(layoutOf(event.height));
					footer().props.onLayout(layoutOf(event.height));
				}
			});
		}
	};
	const runCommands = () => {
		for (const target of native.commands.splice(0)) {
			native.offset = Math.min(Math.max(0, target), maxOffset());
			emitScroll();
		}
	};
	const publishOverlap = (overlap: number) => {
		const previousCover = anchor().coveredHeight;
		act(() => store.getState().updateFloatingComposerHeight(overlap));
		const { height } = flattened(footer().props.style);
		if (height !== native.cover) {
			native.cover = height;
			native.events.push({ kind: 'content', height: content() }, { kind: 'footer', height });
		}
		const coverGrowth = anchor().coveredHeight - previousCover;
		if (anchor().enabled && coverGrowth) {
			native.offset = Math.min(Math.max(0, native.offset + coverGrowth), maxOffset());
			emitScroll();
		}
	};
	const resizeViewport = (viewportLoss: number) => {
		const wasAtEnd = Math.abs(native.offset - maxOffset()) < 1;
		const bottom = native.offset + native.viewport;
		native.viewport -= viewportLoss;
		native.events.push({ kind: 'viewport', height: native.viewport });
		const target = Math.max(0, (wasAtEnd ? content() : Math.min(bottom, content())) - native.viewport);
		if (target !== native.offset) {
			native.offset = target;
			emitScroll();
		}
	};
	const settle = async () => {
		for (let turn = 0; turn < 8; turn++) {
			deliverEvents();
			runCommands();
			await act(async () => {
				await jest.advanceTimersByTimeAsync(200);
			});
		}
	};
	const drag = async (offset: number) => {
		const from = scrollEvent({ offset: native.offset, content: content(), viewport: native.viewport });
		native.offset = offset;
		const to = scrollEvent({ offset, content: content(), viewport: native.viewport });
		act(() => void fireEvent(list(), 'scrollBeginDrag', from));
		act(() => void fireEvent.scroll(list(), to));
		act(() => void fireEvent(list(), 'scrollEndDrag', to));
		await settle();
	};

	const room = () => (
		<ComposerProvider roomTitle='room' sharing={false}>
			<StoreReader />
			<List
				listRef={listRef}
				data={rowsUpTo(native.rows)}
				dataKey={0}
				extraData={null}
				renderItem={({ item }) => (
					<View testID={item.id}>
						<Text>{item.id}</Text>
					</View>
				)}
				onStartReached={jest.fn()}
				onDragStart={jest.fn()}
				jumpToBottom={jest.fn()}
				isAnchored={false}
				isJumpScrolling={() => false}
			/>
		</ComposerProvider>
	);
	render(room());
	const measureRows = () =>
		screen.queryAllByText(/^row-/).forEach(row => {
			act(() => ancestorWithLayout(row).props.onLayout(layoutOf(ROW)));
		});
	act(() => {
		fireEvent(list(), 'layout', layoutOf(VIEWPORT));
		jest.runOnlyPendingTimers();
	});
	native.offset = maxOffset();
	for (let pass = 0; pass < 4; pass++) {
		measureRows();
		emitScroll();
		deliverEvents();
		act(() => jest.advanceTimersByTime(50));
	}
	await settle();
	listRef.current.getNativeScrollRef().scrollTo = ({ y }: { y: number }) => native.commands.push(y);
	publishOverlap(OVERLAP);
	await settle();

	const receiveMessage = async () => {
		native.rows += 1;
		screen.rerender(room());
		await act(async () => {
			await jest.advanceTimersByTimeAsync(FRAME_MS);
		});
		native.events.push({ kind: 'content', height: content() });
	};

	return {
		native,
		publishOverlap,
		receiveMessage,
		resizeViewport,
		deliverEvents,
		runCommands,
		settle,
		distanceFromEnd: () => maxOffset() - native.offset,
		scrollUp: async (distance: number) => {
			await drag(maxOffset() - distance);
			measureRows();
			await settle();
		}
	};
};

const openScrolledUp = async (distance: number, overlap: number) => {
	const room = await openRoom();
	room.publishOverlap(overlap);
	await room.settle();
	await room.scrollUp(distance);
	expect(room.distanceFromEnd()).toBe(distance);
	return room;
};

beforeEach(() => {
	jest.useFakeTimers();
	jest.replaceProperty(Platform, 'OS', 'ios');
	jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('the bottom row stays above the composer in the live room', () => {
	it.each([
		{ overlap: 64, next: 128 },
		{ overlap: 128, next: 64 }
	])('when the list is far from the end and the overlap goes $overlap -> $next', async ({ overlap, next }) => {
		const room = await openScrolledUp(400, overlap);
		room.publishOverlap(next);
		await room.settle();
		expect(room.distanceFromEnd()).toBe(400);
	});

	it.each([
		{ overlap: 64, next: 128 },
		{ overlap: 128, next: 64 }
	])('when the list is at the end and the overlap goes $overlap -> $next', async ({ overlap, next }) => {
		const room = await openRoom();
		room.publishOverlap(overlap);
		await room.settle();
		expect(room.distanceFromEnd()).toBe(0);
		room.publishOverlap(next);
		await room.settle();
		expect(room.distanceFromEnd()).toBe(0);
	});

	it.each([
		{ distance: 71, overlap: 86 },
		{ distance: 100, overlap: 128 },
		{ distance: 134, overlap: 128 }
	])('when the user is $distance above the end and the overlap goes $overlap -> 64', async ({ distance, overlap }) => {
		const room = await openScrolledUp(distance, overlap);
		room.publishOverlap(64);
		await room.settle();
		expect(room.distanceFromEnd()).toBe(distance);
	});

	const lags = [0, 1, 2].flatMap(beforeJavaScript => [0, 1, 2].map(beforeScrollTo => ({ beforeJavaScript, beforeScrollTo })));
	const keyboard = [
		{ motion: 'closes', viewportLoss: -FRAME },
		{ motion: 'opens', viewportLoss: FRAME }
	];
	const overlaps = [
		{ overlap: 64, next: 128 },
		{ overlap: 128, next: 64 }
	];
	it.each(keyboard.flatMap(motion => overlaps.flatMap(change => lags.map(lag => ({ ...motion, ...change, ...lag })))))(
		'while the keyboard $motion and the overlap goes $overlap -> $next, with $beforeJavaScript frames before JavaScript reads the scroll and $beforeScrollTo before scrollTo runs',
		async ({ viewportLoss, overlap, next, beforeJavaScript, beforeScrollTo }) => {
			const room = await openScrolledUp(800, overlap);
			room.publishOverlap(next);
			for (let frame = 0; frame < beforeJavaScript; frame++) room.resizeViewport(viewportLoss);
			room.deliverEvents();
			for (let frame = 0; frame < beforeScrollTo; frame++) room.resizeViewport(viewportLoss);
			room.runCommands();
			await room.settle();
			expect(room.distanceFromEnd()).toBe(800);
		}
	);

	type Room = Awaited<ReturnType<typeof openRoom>>;
	type Step = (room: Room, next: number) => unknown;
	const messageArrives: Step = room => room.receiveMessage();
	const composerChanges: Step = (room, next) => room.publishOverlap(next);
	const scrollCommandRuns: Step = room => room.runCommands();
	const footerLayoutArrives: Step = room => room.deliverEvents();
	const javaScriptCatchesUp: Step = room => room.settle();
	const followOrders = [
		{
			order: 'the scroll to a new message has finished before the composer changes',
			steps: [messageArrives, scrollCommandRuns, javaScriptCatchesUp, composerChanges]
		},
		{
			order: 'the scroll to a new message runs just before the composer changes and JavaScript hears both together',
			steps: [messageArrives, scrollCommandRuns, composerChanges]
		},
		{
			order: 'the composer changes before the scroll to a new message runs',
			steps: [messageArrives, composerChanges, scrollCommandRuns]
		},
		{
			order: 'a message arrives after the composer changes and before the footer layout reaches JavaScript',
			steps: [composerChanges, messageArrives]
		},
		{
			order: 'a message arrives after the footer layout reaches JavaScript',
			steps: [composerChanges, footerLayoutArrives, messageArrives]
		}
	];
	it.each(followOrders.flatMap(follow => overlaps.map(change => ({ ...follow, ...change }))))(
		'when the list follows the end, the overlap goes $overlap -> $next and $order',
		async ({ steps, overlap, next }) => {
			const room = await openRoom();
			room.publishOverlap(overlap);
			await room.settle();
			for (const step of steps) await step(room, next);
			await room.settle();
			expect(room.distanceFromEnd()).toBe(0);
		}
	);

	it.each([-64, 64])('when only the viewport loses %i, as with the composer in the layout flow', async viewportLoss => {
		const room = await openScrolledUp(100, 64);
		room.resizeViewport(viewportLoss);
		await room.settle();
		expect(room.distanceFromEnd()).toBe(100);
	});
});
