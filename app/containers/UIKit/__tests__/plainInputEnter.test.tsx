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
