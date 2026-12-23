import { Provider } from 'react-redux';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ModalBlockWithContext } from '../MessageBlock';
import { mockedStore } from '~/reducers/mockedStore';

const label = { type: 'plain_text', text: 'Label' };

const singleLine = (extra: object = {}) => ({
	type: 'input',
	blockId: 'block-1',
	label,
	element: { type: 'plain_text_input', actionId: 'field', ...extra }
});

const renderModal = (blocks: object[], context: object = {}) => {
	const props = {
		action: jest.fn().mockResolvedValue(undefined),
		state: jest.fn(),
		submitOnEnter: jest.fn(),
		viewId: 'view-1',
		appId: 'app-1',
		...context
	};
	render(
		<Provider store={mockedStore}>
			<ModalBlockWithContext blocks={blocks} {...props} />
		</Provider>
	);
	return props;
};

const pressEnter = async (testID = 'uikit-input-field') => {
	await act(async () => {
		fireEvent(screen.getByTestId(testID), 'submitEditing');
	});
};

describe('plain_text_input return key', () => {
	it('calls submitOnEnter once for a single-line input', async () => {
		const props = renderModal([singleLine()]);

		await pressEnter();

		expect(props.submitOnEnter).toHaveBeenCalledTimes(1);
		expect(props.action).not.toHaveBeenCalled();
	});

	it('calls submitOnEnter for a single-line input inside an actions block', async () => {
		const props = renderModal([
			{
				type: 'actions',
				blockId: 'block-1',
				elements: [{ type: 'plain_text_input', actionId: 'field' }]
			}
		]);

		await pressEnter();

		expect(props.submitOnEnter).toHaveBeenCalledTimes(1);
	});

	describe('with on_enter_pressed', () => {
		it('sends one blockAction with the current value and does not submit', async () => {
			const props = renderModal([singleLine({ dispatchActionConfig: ['on_enter_pressed'] })]);
			fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abc');

			await pressEnter();

			expect(props.action).toHaveBeenCalledTimes(1);
			expect(props.action).toHaveBeenCalledWith({
				blockId: 'block-1',
				appId: 'app-1',
				actionId: 'field',
				value: 'abc',
				viewId: 'view-1'
			});
			expect(props.submitOnEnter).not.toHaveBeenCalled();
		});

		it('does not submit even when it is the only field', async () => {
			const props = renderModal([singleLine({ dispatchActionConfig: ['on_enter_pressed'] })]);

			await pressEnter();

			expect(props.submitOnEnter).not.toHaveBeenCalled();
		});

		it('does not fire the action when dispatchActionConfig lists only other triggers', async () => {
			const props = renderModal([singleLine({ dispatchActionConfig: ['on_character_entered'] })]);

			await pressEnter();

			expect(props.action).not.toHaveBeenCalled();
			expect(props.submitOnEnter).toHaveBeenCalledTimes(1);
		});

		it('does at most one of action and submitOnEnter', async () => {
			const props = renderModal([
				singleLine({
					dispatchActionConfig: ['on_character_entered', 'on_enter_pressed']
				})
			]);

			await pressEnter();

			expect(props.action.mock.calls.length + props.submitOnEnter.mock.calls.length).toBe(1);
		});
	});

	describe('multiline', () => {
		it.each([
			['without dispatchActionConfig', {}],
			['with on_enter_pressed', { dispatchActionConfig: ['on_enter_pressed'] }]
		])('never calls action, state or submitOnEnter %s', async (_, extra) => {
			const props = renderModal([singleLine({ multiline: true, ...extra })]);
			props.state.mockClear();

			await pressEnter();

			expect(props.action).not.toHaveBeenCalled();
			expect(props.state).not.toHaveBeenCalled();
			expect(props.submitOnEnter).not.toHaveBeenCalled();
		});
	});

	describe('without submitOnEnter', () => {
		it('does nothing and does not throw', async () => {
			const props = renderModal([singleLine()], { submitOnEnter: undefined });

			await expect(pressEnter()).resolves.toBeUndefined();

			expect(props.action).not.toHaveBeenCalled();
		});

		it('still dispatches the blockAction with on_enter_pressed', async () => {
			const props = renderModal([singleLine({ dispatchActionConfig: ['on_enter_pressed'] })], { submitOnEnter: undefined });

			await pressEnter();

			expect(props.action).toHaveBeenCalledTimes(1);
		});
	});

	it('is a no-op under the default context and does not throw', async () => {
		const log = jest.spyOn(console, 'log').mockImplementation(() => {});
		render(
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={[singleLine()]} />
			</Provider>
		);
		log.mockClear();

		await expect(pressEnter()).resolves.toBeUndefined();

		expect(log).not.toHaveBeenCalled();
		log.mockRestore();
	});

	it('is a no-op without submitOnEnter and action in the context', async () => {
		const state = jest.fn();
		render(
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={[singleLine()]} state={state} action={undefined} />
			</Provider>
		);
		state.mockClear();

		await expect(pressEnter()).resolves.toBeUndefined();

		expect(state).not.toHaveBeenCalled();
	});
});

const onEnter = { dispatchActionConfig: ['on_enter_pressed'] };

const select = (blockId = 'block-1') => ({
	type: 'input',
	blockId,
	label,
	element: {
		type: 'static_select',
		actionId: 'field',
		placeholder: label,
		options: [{ text: label, value: 'v' }]
	}
});

const renderWithRerender = (blocks: object[], context: object = {}) => {
	const props = {
		action: jest.fn().mockResolvedValue(undefined),
		state: jest.fn(),
		submitOnEnter: jest.fn(),
		viewId: 'view-1',
		appId: 'app-1',
		...context
	};
	const tree = (nextBlocks: object[], nextProps: object) => (
		<Provider store={mockedStore}>
			<ModalBlockWithContext blocks={nextBlocks} {...nextProps} />
		</Provider>
	);
	const utils = render(tree(blocks, props));
	return {
		props,
		rerenderWith: (nextBlocks: object[], nextProps: object = props) => utils.rerender(tree(nextBlocks, nextProps))
	};
};

describe('plain_text_input element changes', () => {
	it('does not throw when modal.update turns a plain_text_input into a static_select', () => {
		const { rerenderWith } = renderWithRerender([singleLine()]);

		expect(() => rerenderWith([select()])).not.toThrow();
		expect(screen.queryByTestId('uikit-input-field')).toBeNull();
	});

	it('does not throw when modal.update turns a static_select into a plain_text_input', () => {
		const { rerenderWith } = renderWithRerender([select()]);

		expect(() => rerenderWith([singleLine()])).not.toThrow();
		expect(screen.getByTestId('uikit-input-field')).toBeTruthy();
	});
});

describe('plain_text_input on_enter_pressed dispatch', () => {
	it('sends the last of several typed values, including an empty one', async () => {
		const props = renderModal([singleLine(onEnter)]);
		fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'a');
		fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abc');

		await pressEnter();
		fireEvent.changeText(screen.getByTestId('uikit-input-field'), '');
		await pressEnter();

		expect(props.action.mock.calls.map(([a]: any[]) => a.value)).toEqual(['abc', '']);
	});

	it('sends the context value when it changed after the user typed', async () => {
		const { props, rerenderWith } = renderWithRerender([singleLine(onEnter)]);
		fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'typed');

		rerenderWith([singleLine(onEnter)], { ...props, values: { field: { value: 'from-update', blockId: 'block-1' } } });
		await pressEnter();

		expect(props.action.mock.calls[0][0].value).toBe('from-update');
	});

	it('sends the typed value when typing happens after a context change', async () => {
		const { props, rerenderWith } = renderWithRerender([singleLine(onEnter)]);
		rerenderWith([singleLine(onEnter)], { ...props, values: { field: { value: 'from-update', blockId: 'block-1' } } });
		fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'typed-after');

		await pressEnter();

		expect(props.action.mock.calls[0][0].value).toBe('typed-after');
	});

	it('sends the initialValue when nothing was typed', async () => {
		const props = renderModal([singleLine({ ...onEnter, initialValue: 'init' })]);

		await pressEnter();

		expect(props.action.mock.calls[0][0].value).toBe('init');
	});

	it('prefers the block appId over the context appId and falls back to it when empty', async () => {
		const withAppId = renderModal([{ ...singleLine(onEnter), appId: 'element-app' }]);
		await pressEnter();
		expect(withAppId.action.mock.calls[0][0].appId).toBe('element-app');

		screen.unmount();
		const emptyAppId = renderModal([{ ...singleLine(onEnter), appId: '' }]);
		await pressEnter();
		expect(emptyAppId.action.mock.calls[0][0].appId).toBe('app-1');
	});

	it('swallows a rejected blockAction, clears loading, never submits, and a later Enter still dispatches', async () => {
		const props = renderModal([singleLine(onEnter)]);
		props.action.mockRejectedValueOnce(new Error('boom'));

		await pressEnter();

		expect(screen.queryByTestId('uikit-input-field-loading')).toBeNull();

		await pressEnter();

		expect(props.action).toHaveBeenCalledTimes(2);
		expect(props.submitOnEnter).not.toHaveBeenCalled();
	});

	it('shows the loading indicator while the blockAction is pending', async () => {
		let resolve: () => void = () => {};
		const props = renderModal([singleLine(onEnter)]);
		props.action.mockReturnValueOnce(new Promise<void>(r => (resolve = r)));

		await pressEnter();
		expect(screen.queryByTestId('uikit-input-field-loading')).not.toBeNull();

		await act(async () => resolve());
		expect(screen.queryByTestId('uikit-input-field-loading')).toBeNull();
	});

	it.each([
		['an object', { on_enter_pressed: true }],
		['a number', 5],
		['a string', 'on_enter_pressed']
	])('falls back to submitOnEnter without throwing when dispatchActionConfig is %s', async (_, dispatchActionConfig) => {
		const props = renderModal([singleLine({ dispatchActionConfig })]);

		await pressEnter();

		expect(props.action).not.toHaveBeenCalled();
		expect(props.submitOnEnter).toHaveBeenCalledTimes(1);
	});
});

describe('plain_text_input typed value among several fields', () => {
	const field = (blockId: string, actionId: string, extra: object = {}) => ({
		type: 'input',
		blockId,
		label,
		element: { type: 'plain_text_input', actionId, ...extra }
	});

	it('sends the typed value of its own field, not of another field', async () => {
		const props = renderModal([
			field('block-1', 'field', onEnter),
			field('block-2', 'other'),
			field('block-3', 'multi', { multiline: true })
		]);
		fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'mine');
		fireEvent.changeText(screen.getByTestId('uikit-input-other'), 'other-text');
		fireEvent.changeText(screen.getByTestId('uikit-input-multi'), 'multi-text');

		await pressEnter('uikit-input-field');

		expect(props.action).toHaveBeenCalledTimes(1);
		expect(props.action.mock.calls[0][0]).toMatchObject({ blockId: 'block-1', actionId: 'field', value: 'mine' });
		expect(props.submitOnEnter).not.toHaveBeenCalled();
	});
});

describe('plain_text_input multiline values', () => {
	it.each([
		['a non-empty string', 'false'],
		['1', 1]
	])('multiline %s never fires anything, even with on_enter_pressed', async (_, multiline) => {
		const props = renderModal([singleLine({ multiline, ...onEnter })]);
		props.state.mockClear();

		await pressEnter();

		expect(props.action).not.toHaveBeenCalled();
		expect(props.state).not.toHaveBeenCalled();
		expect(props.submitOnEnter).not.toHaveBeenCalled();
	});

	it.each([
		['false', false],
		['0', 0],
		['null', null],
		['undefined', undefined]
	])('multiline %s behaves as single line', async (_, multiline) => {
		const props = renderModal([singleLine({ multiline })]);

		await pressEnter();

		expect(props.submitOnEnter).toHaveBeenCalledTimes(1);
		expect(props.action).not.toHaveBeenCalled();
	});
});

describe('plain_text_input context changes between renders', () => {
	it('uses the latest submitOnEnter after a rerender', async () => {
		const { props, rerenderWith } = renderWithRerender([singleLine()]);
		const next = jest.fn();

		rerenderWith([singleLine()], { ...props, submitOnEnter: next });
		await pressEnter();

		expect(next).toHaveBeenCalledTimes(1);
		expect(props.submitOnEnter).not.toHaveBeenCalled();
	});

	it('does nothing after submitOnEnter is removed by a rerender', async () => {
		const { props, rerenderWith } = renderWithRerender([singleLine()]);

		rerenderWith([singleLine()], { ...props, submitOnEnter: undefined });
		await pressEnter();

		expect(props.submitOnEnter).not.toHaveBeenCalled();
		expect(props.action).not.toHaveBeenCalled();
	});

	it('switches from submit to blockAction when dispatchActionConfig is added by a rerender', async () => {
		const { props, rerenderWith } = renderWithRerender([singleLine()]);

		rerenderWith([singleLine(onEnter)]);
		await pressEnter();

		expect(props.action).toHaveBeenCalledTimes(1);
		expect(props.submitOnEnter).not.toHaveBeenCalled();
	});
});

describe('plain_text_input rendering', () => {
	it('shows the initialValue, then the value from a later update', () => {
		const { props, rerenderWith } = renderWithRerender([singleLine({ initialValue: 'hello' })]);
		expect(screen.getByTestId('uikit-input-field').props.value).toBe('hello');

		rerenderWith([singleLine({ initialValue: 'hello' })], { ...props, values: { field: { value: 'new', blockId: 'block-1' } } });

		expect(screen.getByTestId('uikit-input-field').props.value).toBe('new');
	});

	it('renders a multiline TextInput for multiline: true', () => {
		renderModal([singleLine({ multiline: true })]);

		expect(screen.getByTestId('uikit-input-field').props.multiline).toBe(true);
	});

	it('does not carry the typed value over to an input with another actionId at the same position', async () => {
		const { props, rerenderWith } = renderWithRerender([singleLine(onEnter)]);
		fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abc');

		rerenderWith([singleLine({ ...onEnter, actionId: 'other' })]);
		await pressEnter('uikit-input-other');

		expect(props.action).toHaveBeenCalledTimes(1);
		expect(props.action.mock.calls[0][0]).toMatchObject({ actionId: 'other' });
		expect(props.action.mock.calls[0][0].value).not.toBe('abc');
	});
});
