import { Provider } from 'react-redux';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { MessageBlock, ModalBlockWithContext } from '../MessageBlock';
import { mockedStore } from '~/reducers/mockedStore';

const BLOCK_ID = 'b';
const btn = (id: string, extra: object = {}) => ({
	type: 'button',
	actionId: id,
	value: `v-${id}`,
	text: { type: 'plain_text', text: `T-${id}` },
	...extra
});
const btnNoId = (label: string) => ({ type: 'button', text: { type: 'plain_text', text: label } });
const select = (id: string) => ({
	type: 'static_select',
	actionId: id,
	placeholder: { type: 'plain_text', text: `Pick-${id}` },
	options: [{ text: { type: 'plain_text', text: 'Opt' }, value: 'opt' }]
});
const overflow = (id: string) => ({
	type: 'overflow',
	actionId: id,
	options: [{ text: { type: 'plain_text', text: `Of-${id}` }, value: 'o' }]
});
const ids = (n: number) => Array.from({ length: n }, (_, i) => `x${i + 1}`);
const buttons = (n: number) => ids(n).map(i => btn(i));
const blocks = (elements: object[], blockId = BLOCK_ID) => [{ type: 'actions', blockId, elements }];

const messageUi = (elements: object[], action = jest.fn(), blockId = BLOCK_ID) => (
	<Provider store={mockedStore}>
		<MessageBlock blocks={blocks(elements, blockId)} context={{ appId: 'app', rid: 'r', action }} />
	</Provider>
);
const modalUi = (elements: object[], action = jest.fn(), extra: object = {}) => (
	<Provider store={mockedStore}>
		<ModalBlockWithContext blocks={blocks(elements)} appId='app' rid='r' action={action} {...extra} />
	</Provider>
);

const isCollapsed = (node: any) => {
	let n = node;
	while (n) {
		const s = StyleSheet.flatten(n.props?.style);
		if (s && s.height === 0 && s.overflow === 'hidden') return true;
		n = n.parent;
	}
	return false;
};
const visibleTitles = () =>
	screen
		.queryAllByText(/^T-/)
		.filter(n => !isCollapsed(n))
		.map(n => n.props.children);

let consoleError: jest.SpyInstance;
beforeEach(() => {
	consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());
const reactErrors = () => consoleError.mock.calls.map(c => String(c[0])).filter(m => /hooks|Encountered two children|unique "key"/i.test(m));

const deferred = () => {
	let resolve!: () => void;
	const promise = new Promise<void>(r => {
		resolve = r;
	});
	return { promise, resolve };
};
// a pending (loading) button renders a spinner instead of its title
const isLoading = (id: string) => screen.queryByText(`T-${id}`) === null;

describe('actions attack: counts and show-more', () => {
	const cases: [number, number][] = [];
	for (const a of [0, 1, 4, 5, 6, 7, 12]) for (const b of [0, 1, 4, 5, 6, 7, 12]) if (a !== b) cases.push([a, b]);

	it.each(cases)('message: %i -> %i elements renders the new set, no React error', (a, b) => {
		const { rerender } = render(messageUi(buttons(a)));
		rerender(messageUi(buttons(b)));
		expect(screen.queryAllByText(/^T-/)).toHaveLength(b);
		expect(reactErrors()).toEqual([]);
	});

	it.each(cases)('modal: %i -> %i elements renders the new set, no React error', (a, b) => {
		const { rerender } = render(modalUi(buttons(a)));
		rerender(modalUi(buttons(b)));
		expect(screen.queryAllByText(/^T-/)).toHaveLength(b);
		expect(reactErrors()).toEqual([]);
	});

	it.each([6, 7, 12])('initial render with %i elements shows first 5 and a Show more button; pressing shows all', n => {
		render(messageUi(buttons(n)));
		expect(visibleTitles()).toEqual(ids(5).map(i => `T-${i}`));
		fireEvent.press(screen.getByText('Show more'));
		expect(visibleTitles()).toHaveLength(n);
		expect(screen.queryByText('Show more')).toBeNull();
	});

	it('5 elements then 6 collapses to the first 5 with a Show more button', () => {
		const { rerender } = render(messageUi(buttons(5)));
		rerender(messageUi(buttons(6)));
		expect(screen.getByText('Show more')).toBeOnTheScreen();
		expect(visibleTitles()).toEqual(ids(5).map(i => `T-${i}`));
	});

	it('2 elements then 8 collapses to the first 5 with a Show more button', () => {
		const { rerender } = render(messageUi(buttons(2)));
		rerender(messageUi(buttons(8)));
		expect(screen.getByText('Show more')).toBeOnTheScreen();
		expect(visibleTitles()).toHaveLength(5);
	});

	it('8 -> 5 elements drops the Show more button and shows all 5', () => {
		const { rerender } = render(messageUi(buttons(8)));
		rerender(messageUi(buttons(5)));
		expect(screen.queryByText('Show more')).toBeNull();
		expect(visibleTitles()).toHaveLength(5);
	});

	it('8 -> 5 -> 8 shows Show more again with only the first 5 visible', () => {
		const { rerender } = render(messageUi(buttons(8)));
		rerender(messageUi(buttons(5)));
		rerender(messageUi(buttons(8)));
		expect(screen.getByText('Show more')).toBeOnTheScreen();
		expect(visibleTitles()).toHaveLength(5);
	});

	it('Show more pressed in the modal shows all elements', () => {
		render(modalUi(buttons(7)));
		fireEvent.press(screen.getByText('Show more'));
		expect(visibleTitles()).toHaveLength(7);
	});

	it('a 6th element pressed after Show more dispatches with its own actionId', async () => {
		const action = jest.fn();
		render(messageUi(buttons(6), action));
		fireEvent.press(screen.getByText('Show more'));
		await act(() => fireEvent.press(screen.getByText('T-x6')));
		expect(action).toHaveBeenCalledWith(expect.objectContaining({ actionId: 'x6', value: 'v-x6', blockId: BLOCK_ID }));
	});
});

describe('actions attack: dispatch fields', () => {
	it('element blockId and appId win over the block ones', async () => {
		const action = jest.fn();
		render(messageUi([btn('a', { blockId: 'own-block', appId: 'own-app' })], action));
		await act(() => fireEvent.press(screen.getByText('T-a')));
		expect(action).toHaveBeenCalledWith(expect.objectContaining({ actionId: 'a', blockId: 'own-block', appId: 'own-app' }));
	});

	it('block blockId is used when the element has none, after the block blockId changes', async () => {
		const action = jest.fn();
		const { rerender } = render(messageUi([btn('a')], action, 'first'));
		rerender(messageUi([btn('a')], action, 'second'));
		await act(() => fireEvent.press(screen.getByText('T-a')));
		expect(action).toHaveBeenCalledTimes(1);
		expect(action).toHaveBeenCalledWith(expect.objectContaining({ actionId: 'a', blockId: 'second' }));
	});

	it('pressing the same button repeatedly after identical rerenders dispatches each time with the right fields', async () => {
		const action = jest.fn();
		const els = [btn('a'), btn('b')];
		const { rerender } = render(messageUi(els, action));
		await act(() => fireEvent.press(screen.getByText('T-b')));
		rerender(messageUi(els, action));
		rerender(messageUi(els, action));
		await act(() => fireEvent.press(screen.getByText('T-b')));
		await act(() => fireEvent.press(screen.getByText('T-a')));
		expect(action.mock.calls.map(c => [c[0].actionId, c[0].value, c[0].blockId])).toEqual([
			['b', 'v-b', BLOCK_ID],
			['b', 'v-b', BLOCK_ID],
			['a', 'v-a', BLOCK_ID]
		]);
		expect(screen.getByText('T-a')).toBeOnTheScreen();
		expect(screen.getByText('T-b')).toBeOnTheScreen();
	});

	it('a button whose value changes between renders dispatches the new value', async () => {
		const action = jest.fn();
		const { rerender } = render(messageUi([btn('a', { value: 'old' })], action));
		rerender(messageUi([btn('a', { value: 'new' })], action));
		await act(() => fireEvent.press(screen.getByText('T-a')));
		expect(action).toHaveBeenCalledWith(expect.objectContaining({ actionId: 'a', value: 'new' }));
	});

	it('a button whose title changes at the same actionId shows the new title', () => {
		const { rerender } = render(messageUi([btn('a')]));
		rerender(messageUi([btn('a', { text: { type: 'plain_text', text: 'T-renamed' } })]));
		expect(screen.getByText('T-renamed')).toBeOnTheScreen();
		expect(screen.queryByText('T-a')).toBeNull();
	});

	it('modal: an action callback replaced between renders is the one called', async () => {
		const first = jest.fn();
		const second = jest.fn();
		const { rerender } = render(modalUi([btn('a')], first));
		rerender(modalUi([btn('a')], second));
		await act(() => fireEvent.press(screen.getByText('T-a')));
		expect(first).not.toHaveBeenCalled();
		expect(second).toHaveBeenCalledTimes(1);
	});
});

describe('actions attack: per-element state (loading)', () => {
	it('reordering buttons keeps loading on the pending button', async () => {
		const d = deferred();
		const action = jest.fn().mockReturnValue(d.promise);
		const { rerender } = render(messageUi([btn('a'), btn('b')], action));
		await act(async () => {
			fireEvent.press(screen.getByText('T-a'));
		});
		expect(isLoading('a')).toBe(true);
		expect(isLoading('b')).toBe(false);

		rerender(messageUi([btn('b'), btn('a')], action));
		expect(isLoading('a')).toBe(true);
		expect(isLoading('b')).toBe(false);
		await act(async () => d.resolve());
		expect(isLoading('a')).toBe(false);
	});

	it('removing a sibling before the pending button keeps loading on the pending button only', async () => {
		const d = deferred();
		const action = jest.fn().mockReturnValue(d.promise);
		const { rerender } = render(messageUi([btn('a'), btn('b'), btn('c')], action));
		await act(async () => {
			fireEvent.press(screen.getByText('T-c'));
		});
		rerender(messageUi([btn('b'), btn('c')], action));
		expect(isLoading('c')).toBe(true);
		expect(isLoading('b')).toBe(false);
		await act(async () => d.resolve());
	});

	it('removing the pending button does not make a remaining button loading', async () => {
		const d = deferred();
		const action = jest.fn().mockReturnValue(d.promise);
		const { rerender } = render(messageUi([btn('a'), btn('b')], action));
		await act(async () => {
			fireEvent.press(screen.getByText('T-a'));
		});
		rerender(messageUi([btn('b')], action));
		expect(isLoading('b')).toBe(false);
		await act(async () => d.resolve());
		expect(isLoading('b')).toBe(false);
		expect(reactErrors()).toEqual([]);
	});

	it('removing then re-adding the pending button does not resurrect or leak loading, and resolve after unmount is silent', async () => {
		const d = deferred();
		const action = jest.fn().mockReturnValue(d.promise);
		const { rerender } = render(messageUi([btn('a'), btn('b')], action));
		await act(async () => {
			fireEvent.press(screen.getByText('T-a'));
		});
		rerender(messageUi([btn('b')], action));
		rerender(messageUi([btn('a'), btn('b')], action));
		expect(isLoading('b')).toBe(false);
		await act(async () => d.resolve());
		expect(isLoading('a')).toBe(false);
		expect(isLoading('b')).toBe(false);
	});

	it('modal: reordering keeps loading with the pending button', async () => {
		const d = deferred();
		const action = jest.fn().mockReturnValue(d.promise);
		const { rerender } = render(modalUi([btn('a'), btn('b')], action));
		await act(async () => {
			fireEvent.press(screen.getByText('T-b'));
		});
		rerender(modalUi([btn('b'), btn('a')], action));
		expect(isLoading('b')).toBe(true);
		expect(isLoading('a')).toBe(false);
		await act(async () => d.resolve());
	});

	it('crossing 5 -> 6 elements keeps loading on the pending button', async () => {
		const d = deferred();
		const action = jest.fn().mockReturnValue(d.promise);
		const { rerender } = render(messageUi(buttons(5), action));
		await act(async () => {
			fireEvent.press(screen.getByText('T-x3'));
		});
		rerender(messageUi(buttons(6), action));
		expect(isLoading('x3')).toBe(true);
		expect(screen.queryAllByText(/^T-/)).toHaveLength(5);
		await act(async () => d.resolve());
	});

	it('buttons without actionId: removing the pending first button does not move loading onto the remaining one', async () => {
		const d = deferred();
		const action = jest.fn().mockReturnValue(d.promise);
		const { rerender } = render(messageUi([btnNoId('N0'), btnNoId('N1')], action));
		await act(async () => {
			fireEvent.press(screen.getByText('N0'));
		});
		expect(screen.queryByText('N0')).toBeNull();
		rerender(messageUi([btnNoId('N1')], action));
		expect(screen.getByText('N1')).toBeOnTheScreen();
		await act(async () => d.resolve());
	});

	it('duplicate actionIds: pending one button does not put both in loading', async () => {
		const d = deferred();
		const action = jest.fn().mockReturnValue(d.promise);
		render(
			messageUi(
				[btn('dup', { text: { type: 'plain_text', text: 'D1' } }), btn('dup', { text: { type: 'plain_text', text: 'D2' } })],
				action
			)
		);
		await act(async () => {
			fireEvent.press(screen.getByText('D1'));
		});
		expect(screen.getByText('D2')).toBeOnTheScreen();
		await act(async () => d.resolve());
	});
});

describe('actions attack: type swaps', () => {
	it('button -> overflow -> select -> button at the same actionId renders each, no error', () => {
		const { rerender } = render(messageUi([btn('a')]));
		expect(screen.getByText('T-a')).toBeOnTheScreen();
		rerender(messageUi([overflow('a')]));
		expect(screen.queryByText('T-a')).toBeNull();
		rerender(messageUi([select('a')]));
		expect(screen.getByDisplayValue('Pick-a')).toBeOnTheScreen();
		rerender(messageUi([btn('a')]));
		expect(screen.getByText('T-a')).toBeOnTheScreen();
		expect(screen.queryByDisplayValue('Pick-a')).toBeNull();
		expect(reactErrors()).toEqual([]);
	});

	it('no actionId: element at the same index swapping button <-> select re-renders without error', () => {
		const { rerender } = render(messageUi([btnNoId('N0'), btnNoId('N1')]));
		rerender(messageUi([{ ...select('s'), actionId: undefined }, btnNoId('N1')]));
		rerender(messageUi([btnNoId('N0'), { ...select('s'), actionId: undefined }]));
		expect(screen.getByText('N0')).toBeOnTheScreen();
		expect(screen.queryByText('N1')).toBeNull();
		expect(reactErrors()).toEqual([]);
	});

	it('a mixed row (button, overflow, select) loses its middle element without error and keeps the rest working', async () => {
		const action = jest.fn();
		const { rerender } = render(messageUi([btn('a'), overflow('o'), select('s'), btn('z')], action));
		rerender(messageUi([btn('a'), select('s'), btn('z')], action));
		await act(() => fireEvent.press(screen.getByText('T-z')));
		expect(screen.getByDisplayValue('Pick-s')).toBeOnTheScreen();
		expect(action).toHaveBeenCalledWith(expect.objectContaining({ actionId: 'z', value: 'v-z' }));
		expect(reactErrors()).toEqual([]);
	});

	it('select -> button at the same index with no actionId in the modal re-renders without error', () => {
		const sel = { ...select('s'), actionId: undefined };
		const { rerender } = render(modalUi([sel]));
		rerender(modalUi([btnNoId('N0')]));
		rerender(modalUi([sel]));
		expect(reactErrors()).toEqual([]);
	});
});

describe('actions attack: modal context', () => {
	it('static_select shows a value from a changed values context', () => {
		const { rerender } = render(modalUi([select('s')], jest.fn(), { values: {} }));
		expect(screen.getByDisplayValue('Pick-s')).toBeOnTheScreen();
		rerender(modalUi([select('s')], jest.fn(), { values: { s: { value: 'opt' } } }));
		expect(screen.getByDisplayValue('Opt')).toBeOnTheScreen();
		rerender(modalUi([select('s')], jest.fn(), { values: {} }));
		expect(screen.getByDisplayValue('Pick-s')).toBeOnTheScreen();
	});

	it('values context applies to the element with that actionId after elements are removed/reordered', () => {
		const { rerender } = render(modalUi([select('s1'), select('s2')], jest.fn(), { values: { s2: { value: 'opt' } } }));
		rerender(modalUi([select('s2')], jest.fn(), { values: { s2: { value: 'opt' } } }));
		expect(screen.getByDisplayValue('Opt')).toBeOnTheScreen();
		expect(screen.queryByDisplayValue('Pick-s1')).toBeNull();
		expect(reactErrors()).toEqual([]);
	});

	it('modal 6 elements via context change still collapses and expands', () => {
		const { rerender } = render(modalUi(buttons(2), jest.fn(), { errors: {} }));
		rerender(modalUi(buttons(6), jest.fn(), { errors: { x1: 'bad' } }));
		expect(screen.getByText('Show more')).toBeOnTheScreen();
		fireEvent.press(screen.getByText('Show more'));
		expect(visibleTitles()).toHaveLength(6);
	});
});
