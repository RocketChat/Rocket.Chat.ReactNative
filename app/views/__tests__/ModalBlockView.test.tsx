import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { type IKeyboardState, useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ModalBlockView from '../ModalBlockView';
import type { ButtonElement, PlainText } from '@rocket.chat/ui-kit';
import { type IEmitUserInteraction, ModalActions } from '~/containers/UIKit/interfaces';
import EventEmitter from '~/lib/methods/helpers/events';
import { mockedStore } from '~/reducers/mockedStore';
import { triggerBlockAction, triggerCancel, triggerSubmitView } from '~/lib/apps/actions';
import RNPickerSelect from 'react-native-picker-select';

jest.mock(
	'~/containers/KeyboardView',
	() =>
		({ children }: { children: ReactNode }) =>
			children
);

let mockContextProps: Record<string, any>;
let mockBlockAction: (action: { actionId: string; value: unknown; blockId: string }) => Promise<void>;
let mockRenderRealBlocks = false;
jest.mock('~/containers/UIKit/MessageBlock', () => ({
	ModalBlockWithContext: (props: { action: typeof mockBlockAction }) => {
		mockBlockAction = props.action;
		mockContextProps = props;
		if (!mockRenderRealBlocks) {
			return null;
		}
		const RealBlock = jest.requireActual('~/containers/UIKit/MessageBlock').ModalBlockWithContext;
		return jest.requireActual('react').createElement(RealBlock, props);
	}
}));
jest.mock('~/containers/Header/components/HeaderButton', () => {
	const ReactActual = jest.requireActual('react');
	return {
		Container: ({ children }: { children: ReactNode }) => children,
		Item: ({ onPress, testID, title }: { onPress: () => void; testID: string; title?: string }) =>
			ReactActual.createElement('Item', { onPress, testID, title })
	};
});
jest.mock('~/lib/apps/actions', () => ({
	triggerBlockAction: jest.fn(),
	triggerCancel: jest.fn(),
	triggerSubmitView: jest.fn()
}));

const modalData = (triggerId: string, blocks: object[] = []) => ({
	appId: 'app-id',
	viewId: 'view-id',
	triggerId,
	view: {
		id: 'view-id',
		title: { type: 'plain_text', text: 'Title' },
		close: { type: 'button', text: { type: 'plain_text', text: 'Cancel' } },
		submit: { type: 'button', text: { type: 'plain_text', text: 'Submit' } },
		blocks
	}
});

type TNavigation = { replace: jest.Mock; setOptions: jest.Mock; goBack: jest.Mock };

const mockNavigation = (): TNavigation => ({ replace: jest.fn(), setOptions: jest.fn(), goBack: jest.fn() });

const renderModal = (data: ReturnType<typeof modalData>, navigation: TNavigation) => (
	<Provider store={mockedStore}>
		<ModalBlockView
			theme='light'
			navigation={navigation as any}
			route={{ key: 'modal', name: 'ModalBlockView', params: { data } } as any}
		/>
	</Provider>
);

describe('ModalBlockView', () => {
	it('replaces itself when an app reopens the modal with the same view id', () => {
		const navigation = mockNavigation();
		const { rerender } = render(renderModal(modalData('trigger-1'), navigation));

		const reopened = modalData('trigger-2');
		rerender(renderModal(reopened, navigation));

		expect(navigation.replace).toHaveBeenCalledWith('ModalBlockView', { data: reopened });
	});

	const renderHeaderActions = ({ headerLeft, headerRight }: { headerLeft?: () => ReactNode; headerRight?: () => ReactNode }) =>
		render(
			<>
				{headerLeft?.()}
				{headerRight?.()}
			</>
		);

	const renderHeader = (navigation: TNavigation, data = modalData('trigger-1')) => {
		render(renderModal(data, navigation));
		renderHeaderActions(navigation.setOptions.mock.calls[0][0]);
	};

	it('submits the initialOption of radio_button and static_select fields untouched by the user', async () => {
		jest.mocked(triggerSubmitView).mockResolvedValueOnce(false);
		const option = (value: string) => ({ text: { type: 'plain_text', text: value }, value });
		const input = (blockId: string, element: object) => ({
			type: 'input',
			blockId,
			label: { type: 'plain_text', text: blockId },
			element
		});
		renderHeader(
			mockNavigation(),
			modalData('trigger-1', [
				input('radio-block', {
					type: 'radio_button',
					actionId: 'radio',
					options: [option('a'), option('b')],
					initialOption: option('b')
				}),
				input('select-block', { type: 'static_select', actionId: 'select', options: [option('c')], initialOption: option('c') }),
				input('empty-block', { type: 'radio_button', actionId: 'empty', options: [option('')], initialOption: option('') }),
				input('none-block', { type: 'radio_button', actionId: 'none', options: [option('d')] })
			])
		);

		await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

		expect(jest.mocked(triggerSubmitView).mock.calls[0][0].payload.view.state).toEqual({
			'radio-block': { radio: 'b' },
			'select-block': { select: 'c' },
			'empty-block': { empty: '' }
		});
	});

	it('seeds the other fields when a conditional block has no render list', async () => {
		jest.mocked(triggerSubmitView).mockReset().mockResolvedValue(false);
		const blocks = [
			{ type: 'conditional' },
			{
				type: 'input',
				blockId: 'b',
				label: { type: 'plain_text', text: 'b' },
				element: { type: 'plain_text_input', actionId: 'field', initialValue: 'preset' }
			}
		];
		const navigation = mockNavigation();
		render(renderModal(modalData('trigger-1', blocks), navigation));
		const { actions } = navigation.setOptions.mock.calls[0][0].headerRight().props;

		await act(async () => actions[0].onPress());

		expect(jest.mocked(triggerSubmitView).mock.calls[0][0].payload.view.state).toEqual({ b: { field: 'preset' } });
	});

	describe('closing', () => {
		it('closes once the app accepts the submit', async () => {
			jest.mocked(triggerSubmitView).mockResolvedValueOnce(true);
			const navigation = mockNavigation();
			renderHeader(navigation);

			await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

			expect(navigation.goBack).toHaveBeenCalledTimes(1);
		});

		it('stays open when the app keeps the modal after a submit', async () => {
			jest.mocked(triggerSubmitView).mockResolvedValueOnce(false);
			const navigation = mockNavigation();
			renderHeader(navigation);

			await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

			expect(navigation.goBack).not.toHaveBeenCalled();
		});

		it('goes back only once when cancelled while a submit that closes is pending', async () => {
			let resolveSubmit: (value: boolean) => void = () => {};
			jest.mocked(triggerSubmitView).mockReturnValueOnce(
				new Promise(resolve => {
					resolveSubmit = resolve;
				})
			);
			const navigation = mockNavigation();
			renderHeader(navigation);

			fireEvent.press(screen.getByTestId('submit-modal-uikit'));
			await act(async () => fireEvent.press(screen.getByTestId('close-modal-uikit')));
			await act(async () => resolveSubmit(true));

			expect(navigation.goBack).toHaveBeenCalledTimes(1);
		});

		it('closes when a block action answers with modal.close', async () => {
			jest.mocked(triggerBlockAction).mockResolvedValueOnce(true);
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));

			await act(() => mockBlockAction({ actionId: 'action-id', value: 'value', blockId: 'block-id' }));

			expect(navigation.goBack).toHaveBeenCalledTimes(1);
		});

		it('does not go back when a submit settles after the modal was dismissed', async () => {
			let resolveSubmit: (value: boolean) => void = () => {};
			jest.mocked(triggerSubmitView).mockReturnValueOnce(
				new Promise(resolve => {
					resolveSubmit = resolve;
				})
			);
			const navigation = mockNavigation();
			const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
			const { headerRight } = navigation.setOptions.mock.calls[0][0];
			render(headerRight());

			fireEvent.press(screen.getByTestId('submit-modal-uikit'));
			unmount();
			await act(async () => resolveSubmit(true));

			expect(navigation.goBack).not.toHaveBeenCalled();
		});

		it('closes when the app closes the modal over the stream', () => {
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));

			act(() => EventEmitter.emit('view-id', { type: ModalActions.CLOSE, triggerId: 'trigger-2', appId: 'app-id' }));

			expect(navigation.goBack).toHaveBeenCalledTimes(1);
		});

		it('stays open when a block action does not close the modal', async () => {
			jest.mocked(triggerBlockAction).mockResolvedValueOnce(false);
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));

			await act(() => mockBlockAction({ actionId: 'action-id', value: 'value', blockId: 'block-id' }));

			expect(navigation.goBack).not.toHaveBeenCalled();
		});
	});

	describe('submitOnEnter', () => {
		const inputBlock = (blockId: string, element: object) => ({
			type: 'input',
			blockId,
			label: { type: 'plain_text', text: blockId },
			element
		});
		const single = (blockId: string, actionId: string, extra: object = {}) =>
			inputBlock(blockId, { type: 'plain_text_input', actionId, ...extra });
		const option = (value: string) => ({
			text: { type: 'plain_text', text: value },
			value
		});

		beforeEach(() => {
			jest.mocked(triggerSubmitView).mockReset();
			jest.mocked(triggerSubmitView).mockResolvedValue(false);
		});

		const renderWithBlocks = (blocks: object[], data = modalData('trigger-1', blocks)) => {
			const navigation = mockNavigation();
			render(renderModal(data, navigation));
			return navigation;
		};

		const submitOnEnter = () => mockContextProps.submitOnEnter as (() => void) | undefined;

		it.each([
			['no fields', [], false],
			['one single-line input', [single('b', 'a')], true],
			[
				'one single-line input plus radios, multiline and buttons',
				[
					single('b', 'a'),
					inputBlock('r', {
						type: 'radio_button',
						actionId: 'r',
						options: [option('x')]
					}),
					single('m', 'm', { multiline: true }),
					{
						type: 'actions',
						blockId: 'act',
						elements: [
							{
								type: 'button',
								actionId: 'btn',
								text: { type: 'plain_text', text: 'Go' }
							}
						]
					}
				],
				true
			],
			['only a multiline input', [single('m', 'm', { multiline: true })], false],
			['two single-line inputs', [single('b1', 'a1'), single('b2', 'a2')], false],
			[
				'one single-line input and a datepicker input',
				[single('b1', 'a1'), inputBlock('d', { type: 'datepicker', actionId: 'd' })],
				false
			],
			[
				'one single-line input and a time_picker in an actions block',
				[
					single('b1', 'a1'),
					{
						type: 'actions',
						blockId: 'act',
						elements: [{ type: 'time_picker', actionId: 't' }]
					}
				],
				false
			],
			[
				'one single-line input and a datepicker accessory',
				[
					single('b1', 'a1'),
					{
						type: 'section',
						blockId: 'sec',
						text: { type: 'plain_text', text: 'x' },
						accessory: { type: 'datepicker', actionId: 'd' }
					}
				],
				false
			],
			[
				'one single-line input and a static_select',
				[single('b', 'a'), inputBlock('s', { type: 'static_select', actionId: 's', options: [option('x')] })],
				false
			],
			[
				'one single-line input and a multi_static_select',
				[single('b', 'a'), inputBlock('s', { type: 'multi_static_select', actionId: 's', options: [option('x')] })],
				false
			],
			['only a static_select', [inputBlock('s', { type: 'static_select', actionId: 's', options: [option('x')] })], true],
			['only a datepicker', [inputBlock('d', { type: 'datepicker', actionId: 'd' })], true]
		])('is passed to the modal context only when there is exactly one field: %s', (_, blocks, defined) => {
			renderWithBlocks(blocks);

			expect(typeof submitOnEnter()).toBe(defined ? 'function' : 'undefined');
		});

		it('submits the same payload as the header button, including a value typed right before', async () => {
			const blocks = [single('block-1', 'field')];
			const navigation = renderWithBlocks(blocks);
			renderHeaderActions(navigation.setOptions.mock.calls[0][0]);
			act(() =>
				mockContextProps.state({
					actionId: 'field',
					value: 'abc',
					blockId: 'block-1'
				})
			);

			await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));
			const viaButton = jest.mocked(triggerSubmitView).mock.calls[0][0];
			await act(async () => submitOnEnter()?.());

			expect(viaButton.payload.view.state).toEqual({
				'block-1': { field: 'abc' }
			});
			expect(triggerSubmitView).toHaveBeenCalledTimes(2);
			expect(jest.mocked(triggerSubmitView).mock.calls[1][0]).toEqual(viaButton);
		});

		it('submits with the typed value when called right after the state change', async () => {
			renderWithBlocks([single('block-1', 'field')]);

			await act(async () => {
				mockContextProps.state({
					actionId: 'field',
					value: 'abc',
					blockId: 'block-1'
				});
				submitOnEnter()?.();
			});

			expect(triggerSubmitView).toHaveBeenCalledTimes(1);
			expect(jest.mocked(triggerSubmitView).mock.calls[0][0]).toMatchObject({
				viewId: 'view-id',
				appId: 'app-id',
				payload: {
					view: { id: 'view-id', state: { 'block-1': { field: 'abc' } } }
				}
			});
		});

		it('submits when the modal has no submit button', async () => {
			const data = modalData('trigger-1', [single('block-1', 'field')]);
			delete (data.view as any).submit;
			renderWithBlocks([], data);

			await act(async () => submitOnEnter()?.());

			expect(triggerSubmitView).toHaveBeenCalledTimes(1);
		});

		it('submits an empty field like the header button does', async () => {
			renderWithBlocks([single('block-1', 'field')]);

			await act(async () => submitOnEnter()?.());

			expect(triggerSubmitView).toHaveBeenCalledTimes(1);
			expect(jest.mocked(triggerSubmitView).mock.calls[0][0].payload.view.state).toEqual({});
		});

		it('submits an untouched initialValue', async () => {
			renderWithBlocks([single('block-1', 'field', { initialValue: 'preset' })]);

			await act(async () => submitOnEnter()?.());

			expect(jest.mocked(triggerSubmitView).mock.calls[0][0].payload.view.state).toEqual({ 'block-1': { field: 'preset' } });
		});

		it('sends one submit when called twice while the first is pending', async () => {
			let resolveSubmit: (value: boolean) => void = () => {};
			jest.mocked(triggerSubmitView).mockReset();
			jest.mocked(triggerSubmitView).mockReturnValueOnce(
				new Promise(resolve => {
					resolveSubmit = resolve;
				})
			);
			renderWithBlocks([single('block-1', 'field')]);

			await act(async () => {
				submitOnEnter()?.();
				submitOnEnter()?.();
			});
			await act(async () => resolveSubmit(false));

			expect(triggerSubmitView).toHaveBeenCalledTimes(1);
		});

		it('closes the modal when the app accepts the submit', async () => {
			jest.mocked(triggerSubmitView).mockResolvedValue(true);
			const navigation = renderWithBlocks([single('block-1', 'field')]);

			await act(async () => submitOnEnter()?.());

			expect(navigation.goBack).toHaveBeenCalledTimes(1);
		});

		const updateWith = (blocks: object[]) =>
			act(() =>
				EventEmitter.emit('view-id', {
					type: ModalActions.UPDATE,
					appId: 'app-id',
					viewId: 'view-id',
					triggerId: 'trigger-1',
					view: {
						id: 'view-id',
						appId: 'app-id',
						title: { type: 'plain_text', text: 'Title' },
						submit: {
							type: 'button',
							text: { type: 'plain_text', text: 'Submit' }
						},
						blocks
					}
				} as unknown as IEmitUserInteraction)
			);

		it('is removed when modal.update takes the view from one field to two', () => {
			renderWithBlocks([single('b1', 'a1')]);
			expect(typeof submitOnEnter()).toBe('function');

			updateWith([single('b1', 'a1'), single('b2', 'a2')]);

			expect(submitOnEnter()).toBeUndefined();
		});

		it('appears when modal.update takes the view from two fields to one', () => {
			renderWithBlocks([single('b1', 'a1'), single('b2', 'a2')]);
			expect(submitOnEnter()).toBeUndefined();

			updateWith([single('b1', 'a1')]);

			expect(typeof submitOnEnter()).toBe('function');
		});
	});

	describe('Enter in a rendered plain_text_input', () => {
		const single = (blockId: string, actionId: string, extra: object = {}) => ({
			type: 'input',
			blockId,
			label: { type: 'plain_text', text: blockId },
			element: { type: 'plain_text_input', actionId, ...extra }
		});
		const onEnter = { dispatchActionConfig: ['on_enter_pressed'] };

		beforeEach(() => {
			mockRenderRealBlocks = true;
			jest.mocked(triggerSubmitView).mockReset().mockResolvedValue(false);
			jest.mocked(triggerBlockAction).mockReset().mockResolvedValue(false);
		});

		afterEach(() => {
			mockRenderRealBlocks = false;
		});

		const pressEnter = async (testID = 'uikit-input-field') => {
			await act(async () => {
				fireEvent(screen.getByTestId(testID), 'submitEditing');
			});
		};

		const submittedState = (call = 0) => jest.mocked(triggerSubmitView).mock.calls[call][0].payload.view.state;

		it('submits the typed value', async () => {
			render(renderModal(modalData('trigger-1', [single('b', 'field')]), mockNavigation()));

			fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abc');
			await pressEnter();

			expect(triggerSubmitView).toHaveBeenCalledTimes(1);
			expect(submittedState()).toEqual({ b: { field: 'abc' } });
		});

		it('sends one submit for an Enter and a header press while the first is pending', async () => {
			let resolveSubmit: (value: boolean) => void = () => {};
			jest.mocked(triggerSubmitView).mockReturnValueOnce(
				new Promise(resolve => {
					resolveSubmit = resolve;
				})
			);
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1', [single('b', 'field')]), navigation));
			const { actions } = navigation.setOptions.mock.calls[0][0].headerRight().props;

			await pressEnter();
			await act(async () => actions[0].onPress());
			await act(async () => resolveSubmit(false));

			expect(triggerSubmitView).toHaveBeenCalledTimes(1);
		});

		it('submits again with Enter after the first submit rejected', async () => {
			jest.mocked(triggerSubmitView).mockRejectedValueOnce(new Error('boom'));
			render(renderModal(modalData('trigger-1', [single('b', 'field')]), mockNavigation()));

			await pressEnter();
			await pressEnter();

			expect(triggerSubmitView).toHaveBeenCalledTimes(2);
		});

		it('survives a rejected blockAction with on_enter_pressed, clears loading and dispatches again', async () => {
			jest.mocked(triggerBlockAction).mockRejectedValueOnce(new Error('boom'));
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1', [single('b', 'field', onEnter)]), navigation));

			await pressEnter();

			expect(screen.queryByTestId('uikit-input-field-loading')).toBeNull();

			await pressEnter();

			expect(triggerBlockAction).toHaveBeenCalledTimes(2);
			expect(triggerSubmitView).not.toHaveBeenCalled();
			expect(navigation.goBack).not.toHaveBeenCalled();
		});

		const emitBlocks = (blocks: object[]) =>
			act(() =>
				EventEmitter.emit('view-id', {
					type: ModalActions.UPDATE,
					appId: 'app-id',
					viewId: 'view-id',
					triggerId: 'trigger-1',
					view: { ...modalData('trigger-1').view, appId: 'app-id', blocks }
				} as unknown as IEmitUserInteraction)
			);

		it('keeps a value typed before a modal.update that does not change the field', async () => {
			render(renderModal(modalData('trigger-1', [single('b', 'field')]), mockNavigation()));
			fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abc');

			emitBlocks([single('b', 'field')]);
			await pressEnter();

			expect(submittedState()).toEqual({ b: { field: 'abc' } });
		});

		it('lets a pending submit finish after an update that disables Enter, then only the header submits', async () => {
			let resolveSubmit: (value: boolean) => void = () => {};
			jest.mocked(triggerSubmitView).mockReturnValueOnce(
				new Promise(resolve => {
					resolveSubmit = resolve;
				})
			);
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1', [single('b', 'field')]), navigation));

			await pressEnter();
			emitBlocks([single('b', 'field'), single('c', 'second')]);
			await act(async () => resolveSubmit(false));
			await pressEnter();

			expect(triggerSubmitView).toHaveBeenCalledTimes(1);

			const { actions } = navigation.setOptions.mock.calls.at(-1)[0].headerRight().props;
			await act(async () => actions[0].onPress());

			expect(triggerSubmitView).toHaveBeenCalledTimes(2);
		});

		it('sends one blockAction with the typed value, ids and container for on_enter_pressed and never submits', async () => {
			render(renderModal(modalData('trigger-1', [single('b', 'field', onEnter)]), mockNavigation()));
			fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abc');

			await pressEnter();

			expect(triggerBlockAction).toHaveBeenCalledTimes(1);
			expect(jest.mocked(triggerBlockAction).mock.calls[0][0]).toMatchObject({
				actionId: 'field',
				blockId: 'b',
				appId: 'app-id',
				value: 'abc',
				container: { id: 'view-id' }
			});
			expect(triggerSubmitView).not.toHaveBeenCalled();
		});

		it('includes the value of a successful on_enter_pressed blockAction in a later header submit', async () => {
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1', [single('b', 'field', onEnter)]), navigation));
			const { actions } = navigation.setOptions.mock.calls[0][0].headerRight().props;
			fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abc');

			await pressEnter();
			await act(async () => actions[0].onPress());

			expect(triggerSubmitView).toHaveBeenCalledTimes(1);
			expect(submittedState()).toEqual({ b: { field: 'abc' } });
		});

		it('does not submit from Enter after the app closes the modal', async () => {
			render(renderModal(modalData('trigger-1', [single('b', 'field')]), mockNavigation()));
			fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abc');

			act(() => EventEmitter.emit('view-id', { type: ModalActions.CLOSE, triggerId: 'trigger-1', appId: 'app-id' }));
			await pressEnter();

			expect(triggerSubmitView).not.toHaveBeenCalled();
		});

		it('does not submit again from Enter after the app accepted a submit', async () => {
			jest.mocked(triggerSubmitView).mockResolvedValue(true);
			render(renderModal(modalData('trigger-1', [single('b', 'field')]), mockNavigation()));

			await pressEnter();
			await pressEnter();

			expect(triggerSubmitView).toHaveBeenCalledTimes(1);
		});

		it('submits the untouched initialValue of the only field when it sits in a conditional block', async () => {
			const conditional = { type: 'conditional', render: [single('b', 'field', { initialValue: 'preset' })] };
			render(renderModal(modalData('trigger-1', [conditional]), mockNavigation()));

			await pressEnter();

			expect(submittedState()).toEqual({ b: { field: 'preset' } });
		});

		const anchor = single('anchor', 'anchor');
		const select = { type: 'static_select', actionId: 's', options: [], placeholder: { type: 'plain_text', text: 'Pick' } };
		it.each([
			[
				'a section with a select accessory into an input with a select',
				[{ type: 'section', blockId: 'b', text: { type: 'plain_text', text: 'x' }, accessory: select }],
				[{ type: 'input', blockId: 'b', label: { type: 'plain_text', text: 'x' }, element: select }]
			],
			[
				'an input with a plain_text_input into an actions block with one',
				[single('b', 'f')],
				[{ type: 'actions', blockId: 'b', elements: [{ type: 'plain_text_input', actionId: 'f' }] }]
			],
			[
				'a section inside a conditional into an input inside a conditional',
				[
					{
						type: 'conditional',
						render: [{ type: 'section', blockId: 'q', text: { type: 'plain_text', text: 'x' }, accessory: select }]
					}
				],
				[
					{
						type: 'conditional',
						render: [{ type: 'input', blockId: 'q', label: { type: 'plain_text', text: 'x' }, element: select }]
					}
				]
			],
			[
				'a context block with two buttons into one with a single button',
				[
					{
						type: 'context',
						blockId: 'ctx',
						elements: [
							{ type: 'button', actionId: 'b1', text: { type: 'plain_text', text: 'One' } },
							{ type: 'button', actionId: 'b2', text: { type: 'plain_text', text: 'Two' } }
						]
					}
				],
				[
					{
						type: 'context',
						blockId: 'ctx',
						elements: [{ type: 'button', actionId: 'b1', text: { type: 'plain_text', text: 'One' } }]
					}
				]
			]
		])('renders after modal.update turns %s', (_, from, to) => {
			render(renderModal(modalData('trigger-1', [anchor, ...from]), mockNavigation()));

			emitBlocks([anchor, ...to]);

			expect(screen.getByTestId('uikit-input-anchor')).toBeTruthy();
		});

		it('does not show today for a datepicker with no value and no initialDate', () => {
			const { language } = mockedStore.getState().login.user;
			render(
				renderModal(
					modalData('trigger-1', [
						{
							type: 'input',
							blockId: 'd',
							label: { type: 'plain_text', text: 'Date' },
							element: { type: 'datepicker', actionId: 'date' }
						}
					]),
					mockNavigation()
				)
			);

			expect(screen.queryByText(new Date().toLocaleDateString(language))).toBeNull();
		});

		it('shows the initialDate of an untouched datepicker', () => {
			const { language } = mockedStore.getState().login.user;
			render(
				renderModal(
					modalData('trigger-1', [
						{
							type: 'input',
							blockId: 'd',
							label: { type: 'plain_text', text: 'Date' },
							element: { type: 'datepicker', actionId: 'date', initialDate: '2020-01-01' }
						}
					]),
					mockNavigation()
				)
			);

			expect(screen.getByText(new Date(2020, 0, 1).toLocaleDateString(language))).toBeTruthy();
		});

		const pendingBlockAction = () => {
			let resolveAction: (value: boolean) => void = () => {};
			jest.mocked(triggerBlockAction).mockReturnValueOnce(
				new Promise(resolve => {
					resolveAction = resolve;
				})
			);
			return (value: boolean) => act(async () => resolveAction(value));
		};

		it('keeps showing the picked date after modal.update moves the date block', () => {
			const { language } = mockedStore.getState().login.user;
			const dateBlock = {
				type: 'input',
				blockId: 'd',
				label: { type: 'plain_text', text: 'Date' },
				element: { type: 'datepicker', actionId: 'date', initialDate: '2020-01-01' }
			};
			const intro = { type: 'section', blockId: 'intro', text: { type: 'plain_text', text: 'Intro' } };
			render(renderModal(modalData('trigger-1', [dateBlock]), mockNavigation()));

			act(() => mockContextProps.state({ actionId: 'date', blockId: 'd', value: '2024-05-06' }));
			emitBlocks([intro, dateBlock]);

			expect(screen.getByText(new Date(2024, 4, 6).toLocaleDateString(language))).toBeTruthy();
			expect(screen.queryByText(new Date(2020, 0, 1).toLocaleDateString(language))).toBeNull();
		});

		const contextBlock = (lines: string[]) => ({
			type: 'context',
			blockId: 'ctx',
			elements: lines.map(text => ({ type: 'plain_text', text }))
		});

		it('keeps a static_select pick on screen when modal.update changes another block before the action settles', async () => {
			const selectBlock = {
				type: 'actions',
				blockId: 'act',
				elements: [
					{
						type: 'static_select',
						actionId: 'pick',
						blockId: 'act',
						placeholder: { type: 'plain_text', text: 'Pick' },
						options: [
							{ text: { type: 'plain_text', text: 'A' }, value: 'a' },
							{ text: { type: 'plain_text', text: 'B' }, value: 'b' }
						]
					}
				]
			};
			render(renderModal(modalData('trigger-1', [selectBlock, contextBlock(['one'])]), mockNavigation()));
			let settle: (value: boolean) => void = () => {};
			const reply = new Promise<boolean>(resolve => {
				settle = resolve;
			});
			jest.mocked(triggerBlockAction).mockReturnValue(reply);

			await act(async () => {
				screen.UNSAFE_getByType(RNPickerSelect).instance.onValueChange('b', 2);
			});
			emitBlocks([selectBlock, contextBlock(['one', 'two'])]);
			await act(async () => settle(false));

			expect(screen.UNSAFE_getByType(RNPickerSelect).props.value).toBe('b');
		});

		it.each([
			[
				'a multi_static_select in an actions block',
				{
					type: 'actions',
					blockId: 'act',
					elements: [
						{
							type: 'multi_static_select',
							actionId: 'multi',
							blockId: 'act',
							placeholder: { type: 'plain_text', text: 'Pick' },
							options: [{ text: { type: 'plain_text', text: 'A' }, value: 'a' }]
						}
					]
				},
				() => screen.getByText('0 selecteds')
			],
			['a plain_text_input', single('b', 'field'), () => screen.getByTestId('uikit-input-field')]
		])('keeps %s mounted when modal.update changes another block', (_, block, find) => {
			render(renderModal(modalData('trigger-1', [block, contextBlock(['one'])]), mockNavigation()));
			const before = find();

			emitBlocks([block, contextBlock(['one', 'two'])]);

			expect(find()).toBe(before);
		});

		it('keeps text typed while an on_enter_pressed blockAction is pending', async () => {
			const resolveAction = pendingBlockAction();
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1', [single('b', 'field', onEnter)]), navigation));
			const { actions } = navigation.setOptions.mock.calls[0][0].headerRight().props;
			fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abc');

			await pressEnter();
			fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abcd');
			await resolveAction(false);

			expect(jest.mocked(triggerBlockAction).mock.calls[0][0]).toMatchObject({ value: 'abc' });
			expect(screen.getByTestId('uikit-input-field').props.value).toBe('abcd');
			await act(async () => actions[0].onPress());
			expect(submittedState()).toEqual({ b: { field: 'abcd' } });
		});

		it('keeps the loading indicator while an on_enter_pressed blockAction is pending and the user types', async () => {
			const resolveAction = pendingBlockAction();
			render(renderModal(modalData('trigger-1', [single('b', 'field', onEnter)]), mockNavigation()));

			await pressEnter();
			await act(async () => {
				fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'abcd');
			});

			expect(screen.getByTestId('uikit-input-field-loading')).toBeTruthy();
			await resolveAction(false);
			expect(screen.queryByTestId('uikit-input-field-loading')).toBeNull();
		});

		it('keeps the loading indicator until the last of two pending on_enter_pressed blockActions settles', async () => {
			const resolveFirst = pendingBlockAction();
			const resolveSecond = pendingBlockAction();
			render(renderModal(modalData('trigger-1', [single('b', 'field', onEnter)]), mockNavigation()));

			await pressEnter();
			await pressEnter();
			await resolveFirst(false);

			expect(screen.getByTestId('uikit-input-field-loading')).toBeTruthy();
			await resolveSecond(false);
			expect(screen.queryByTestId('uikit-input-field-loading')).toBeNull();
		});

		it('shows loading while a keystroke in a plain_text_input inside an actions block is pending', async () => {
			const resolveAction = pendingBlockAction();
			render(
				renderModal(
					modalData('trigger-1', [
						{ type: 'actions', blockId: 'b', elements: [{ type: 'plain_text_input', actionId: 'field', blockId: 'b' }] }
					]),
					mockNavigation()
				)
			);

			await act(async () => {
				fireEvent.changeText(screen.getByTestId('uikit-input-field'), 'a');
			});

			expect(screen.getByTestId('uikit-input-field-loading')).toBeTruthy();
			await resolveAction(false);
			expect(screen.queryByTestId('uikit-input-field-loading')).toBeNull();
		});

		it('writes a pending block action on one field when the user types in another field meanwhile', async () => {
			const resolveAction = pendingBlockAction();
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1', [single('b', 'field'), single('c', 'other')]), navigation));
			const { actions } = navigation.setOptions.mock.calls[0][0].headerRight().props;

			let pending: Promise<void> = Promise.resolve();
			act(() => {
				pending = mockBlockAction({ actionId: 'field', value: 'F', blockId: 'b' });
			});
			fireEvent.changeText(screen.getByTestId('uikit-input-other'), 'G');
			await resolveAction(false);
			await act(async () => {
				await pending;
			});
			await act(async () => actions[0].onPress());

			expect(submittedState()).toEqual({ b: { field: 'F' }, c: { other: 'G' } });
		});

		it.each([
			['in order', ['first', 'second']],
			['out of order', ['second', 'first']]
		])('keeps the value of the later of two block actions on one field when they settle %s', async (_, settleOrder) => {
			const settle: Record<string, (value: boolean) => Promise<void>> = {};
			settle.first = pendingBlockAction();
			settle.second = pendingBlockAction();
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1', [single('b', 'field')]), navigation));
			const { actions } = navigation.setOptions.mock.calls[0][0].headerRight().props;

			let first: Promise<void> = Promise.resolve();
			let second: Promise<void> = Promise.resolve();
			act(() => {
				first = mockBlockAction({ actionId: 'field', value: 'first', blockId: 'b' });
				second = mockBlockAction({ actionId: 'field', value: 'second', blockId: 'b' });
			});
			for (const name of settleOrder) {
				await settle[name](false);
			}
			await act(async () => {
				await Promise.all([first, second]);
			});
			await act(async () => actions[0].onPress());

			expect(submittedState()).toEqual({ b: { field: 'second' } });
		});

		const findButton = () => screen.getByText('Go');
		const findInput = () => screen.getByTestId('uikit-input-element');
		const asIs = (block: object) => block;
		const inConditional = (block: object) => ({ type: 'conditional', render: [block] });
		it.each([
			['a plain_text_input for a button', 'plain_text_input', 'button', findButton, asIs],
			['a button for a plain_text_input', 'button', 'plain_text_input', findInput, asIs],
			['a plain_text_input for a button in a conditional block', 'plain_text_input', 'button', findButton, inConditional],
			['a button for a plain_text_input in a conditional block', 'button', 'plain_text_input', findInput, inConditional]
		])('renders after modal.update swaps %s inside an actions block', (_, from, to, findSwappedIn, wrap) => {
			const actionsBlock = (type: string) =>
				wrap({
					type: 'actions',
					blockId: 'actions',
					elements: [{ type, actionId: 'element', appId: 'app-id', blockId: 'actions', text: { type: 'plain_text', text: 'Go' } }]
				});
			render(renderModal(modalData('trigger-1', [actionsBlock(from)]), mockNavigation()));

			act(() =>
				EventEmitter.emit('view-id', {
					type: ModalActions.UPDATE,
					appId: 'app-id',
					viewId: 'view-id',
					triggerId: 'trigger-1',
					view: { ...modalData('trigger-1').view, appId: 'app-id', blocks: [actionsBlock(to)] }
				} as unknown as IEmitUserInteraction)
			);

			expect(findSwappedIn()).toBeTruthy();
		});
	});

	describe('after modal.update', () => {
		type TViewOverrides = { title: string; close?: string; submit?: string };

		const plain = (text: string): PlainText => ({ type: 'plain_text', text });
		const button = (text: string): ButtonElement => ({
			type: 'button',
			text: plain(text),
			appId: 'app-id',
			blockId: 'header',
			actionId: text
		});

		const updateEvent = ({ title, close, submit }: TViewOverrides) =>
			({
				type: ModalActions.UPDATE,
				appId: 'app-id',
				viewId: 'view-id',
				triggerId: 'trigger-1',
				view: {
					id: 'view-id',
					appId: 'app-id',
					title: plain(title),
					...(close === undefined ? {} : { close: button(close) }),
					...(submit === undefined ? {} : { submit: button(submit) }),
					blocks: []
				}
			}) as IEmitUserInteraction;

		const emitUpdate = (overrides: TViewOverrides) => act(() => EventEmitter.emit('view-id', updateEvent(overrides)));

		const lastHeader = (navigation: TNavigation) => navigation.setOptions.mock.calls.at(-1)[0];

		it('shows the updated title, close and submit labels in the header', () => {
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));

			emitUpdate({ title: 'Updated title', close: 'Dismiss', submit: 'Save changes' });
			renderHeaderActions(lastHeader(navigation));

			expect(lastHeader(navigation).title).toBe('Updated title');
			expect(screen.getByTestId('close-modal-uikit').props.title).toBe('Dismiss');
			expect(screen.getByTestId('submit-modal-uikit').props.title).toBe('Save changes');
		});

		it('removes the submit button when the updated view has none', () => {
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));

			emitUpdate({ title: 'Title', close: 'Cancel' });

			expect(lastHeader(navigation).headerRight).toBeUndefined();
		});

		it('removes the close button when the updated view has none', () => {
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));

			emitUpdate({ title: 'Title', submit: 'Submit' });

			expect(lastHeader(navigation).headerLeft).toBeUndefined();
		});

		it('keeps the header unchanged when only errors are emitted', () => {
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));
			const callsBefore = navigation.setOptions.mock.calls.length;

			act(() =>
				EventEmitter.emit('view-id', {
					type: ModalActions.ERRORS,
					appId: 'app-id',
					triggerId: 'trigger-2',
					viewId: 'view-id',
					errors: [{ a: 'bad' }]
				})
			);

			expect(navigation.setOptions).toHaveBeenCalledTimes(callsBefore);
		});

		it('submits to the app of the updated view', async () => {
			jest.mocked(triggerSubmitView).mockClear();
			jest.mocked(triggerSubmitView).mockResolvedValueOnce(false);
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));
			const event = updateEvent({ title: 'Title B', close: 'Close B', submit: 'Submit B' });
			event.appId = 'app-b';

			act(() => EventEmitter.emit('view-id', event));
			renderHeaderActions(lastHeader(navigation));
			await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

			expect(jest.mocked(triggerSubmitView).mock.calls[0][0]).toMatchObject({ viewId: 'view-id', appId: 'app-b' });
		});

		it('cancels with the updated view', async () => {
			jest.mocked(triggerCancel).mockClear();
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));

			emitUpdate({ title: 'Title B', close: 'Close B', submit: 'Submit B' });
			renderHeaderActions(lastHeader(navigation));
			await act(async () => fireEvent.press(screen.getByTestId('close-modal-uikit')));

			expect(jest.mocked(triggerCancel).mock.calls[0][0].view.title).toEqual({ type: 'plain_text', text: 'Title B' });
		});
	});

	describe('bottom inset', () => {
		const defaultInsets = jest.mocked(useSafeAreaInsets).getMockImplementation();
		const defaultKeyboardState = jest.mocked(useKeyboardState).getMockImplementation();

		afterEach(() => {
			jest.mocked(useSafeAreaInsets).mockImplementation(defaultInsets);
			jest.mocked(useKeyboardState).mockImplementation(defaultKeyboardState);
		});

		const contentPaddingBottom = (isKeyboardVisible: boolean) => {
			jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, right: 0, bottom: 34, left: 0 });
			jest.mocked(useKeyboardState).mockImplementation((selector?: (state: IKeyboardState) => unknown) =>
				selector?.({
					isVisible: isKeyboardVisible,
					height: 0,
					duration: 0,
					timestamp: 0,
					target: -1,
					type: 'default',
					appearance: 'light'
				})
			);
			render(renderModal(modalData('trigger-1'), mockNavigation()));
			return StyleSheet.flatten(screen.UNSAFE_getByType(ScrollView).props.contentContainerStyle).paddingBottom;
		};

		it('keeps the content above the home indicator while the keyboard is hidden', () => {
			expect(contentPaddingBottom(false)).toBe(16 + 34);
		});

		it('drops the home indicator inset while the keyboard is open', () => {
			expect(contentPaddingBottom(true)).toBe(16);
		});
	});
});
