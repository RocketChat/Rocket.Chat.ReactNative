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

jest.mock(
	'~/containers/KeyboardView',
	() =>
		({ children }: { children: ReactNode }) =>
			children
);

let mockBlockAction: (action: { actionId: string; value: unknown; blockId: string }) => Promise<void>;
jest.mock('~/containers/UIKit/MessageBlock', () => ({
	ModalBlockWithContext: ({ action }: { action: typeof mockBlockAction }) => {
		mockBlockAction = action;
		return null;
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

		describe('submit after the modal closed', () => {
			beforeEach(() => jest.mocked(triggerSubmitView).mockReset());

			it('sends once when Submit is tapped again after the app accepted the submit', async () => {
				jest.mocked(triggerSubmitView).mockResolvedValue(true);
				renderHeader(mockNavigation());

				await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));
				await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

				expect(triggerSubmitView).toHaveBeenCalledTimes(1);
			});

			it('does not send when Submit is tapped after Cancel', async () => {
				renderHeader(mockNavigation());

				await act(async () => fireEvent.press(screen.getByTestId('close-modal-uikit')));
				await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

				expect(triggerSubmitView).not.toHaveBeenCalled();
			});

			it('does not send when Submit is tapped after a block action closed the modal', async () => {
				jest.mocked(triggerBlockAction).mockResolvedValueOnce(true);
				renderHeader(mockNavigation());

				await act(() => mockBlockAction({ actionId: 'action-id', value: 'value', blockId: 'block-id' }));
				await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

				expect(triggerSubmitView).not.toHaveBeenCalled();
			});

			it('does not send when Submit is tapped after the app closed the modal over the stream', async () => {
				renderHeader(mockNavigation());

				act(() => EventEmitter.emit('view-id', { type: ModalActions.CLOSE, triggerId: 'trigger-2', appId: 'app-id' }));
				await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

				expect(triggerSubmitView).not.toHaveBeenCalled();
			});

			it('sends once when Submit is tapped twice before the app answers', async () => {
				jest.mocked(triggerSubmitView).mockReturnValue(new Promise(() => {}));
				renderHeader(mockNavigation());

				fireEvent.press(screen.getByTestId('submit-modal-uikit'));
				await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

				expect(triggerSubmitView).toHaveBeenCalledTimes(1);
			});

			it('sends again when the app kept the modal open after the first submit', async () => {
				jest.mocked(triggerSubmitView).mockResolvedValue(false);
				renderHeader(mockNavigation());

				await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));
				await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

				expect(triggerSubmitView).toHaveBeenCalledTimes(2);
			});
		});

		it('stays open when a block action does not close the modal', async () => {
			jest.mocked(triggerBlockAction).mockResolvedValueOnce(false);
			const navigation = mockNavigation();
			render(renderModal(modalData('trigger-1'), navigation));

			await act(() => mockBlockAction({ actionId: 'action-id', value: 'value', blockId: 'block-id' }));

			expect(navigation.goBack).not.toHaveBeenCalled();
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
