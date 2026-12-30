import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import ModalBlockView from '../ModalBlockView';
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

const nameInput = {
	type: 'input',
	blockId: 'name-block',
	label: { type: 'plain_text', text: 'Name' },
	element: { type: 'plain_text_input', actionId: 'name', initialValue: 'Jane' }
};

const modalData = (triggerId: string, blocks: object[] = [nameInput]) => ({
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

type TNavigation = {
	replace: jest.Mock;
	setOptions: jest.Mock;
	goBack: jest.Mock;
};

const mockNavigation = (): TNavigation => ({
	replace: jest.fn(),
	setOptions: jest.fn(),
	goBack: jest.fn()
});

const renderModal = (data: ReturnType<typeof modalData>, navigation: TNavigation) => (
	<Provider store={mockedStore}>
		<ModalBlockView
			theme='light'
			navigation={navigation as any}
			route={{ key: 'modal', name: 'ModalBlockView', params: { data } } as any}
		/>
	</Provider>
);

const renderLastHeader = (navigation: TNavigation) => {
	const { headerLeft, headerRight } = navigation.setOptions.mock.calls.at(-1)[0];
	render(
		<>
			{headerLeft?.()}
			{headerRight?.()}
		</>
	);
};

const deferred = () => {
	let resolve: (value: boolean) => void = () => {};
	const promise = new Promise<boolean>(r => {
		resolve = r;
	});
	return { promise, resolve };
};

describe('ModalBlockView viewClosed', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	describe('when the user leaves without tapping Cancel', () => {
		it('sends viewClosed once with the current view state on unmount', () => {
			const navigation = mockNavigation();
			const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

			unmount();

			expect(triggerCancel).toHaveBeenCalledTimes(1);
			expect(jest.mocked(triggerCancel).mock.calls[0][0]).toMatchObject({
				appId: 'app-id',
				viewId: 'view-id',
				isCleared: true,
				view: {
					id: 'view-id',
					state: { 'name-block': { name: 'Jane' } }
				}
			});
		});

		it('sends the view as last updated by the app', () => {
			const navigation = mockNavigation();
			const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

			act(() =>
				EventEmitter.emit('view-id', {
					type: ModalActions.UPDATE,
					appId: 'app-id',
					viewId: 'view-id',
					triggerId: 'trigger-1',
					view: {
						...modalData('trigger-1').view,
						title: { type: 'plain_text', text: 'Updated title' }
					}
				} as unknown as IEmitUserInteraction)
			);
			unmount();

			expect(triggerCancel).toHaveBeenCalledTimes(1);
			expect(jest.mocked(triggerCancel).mock.calls[0][0]).toMatchObject({
				appId: 'app-id',
				viewId: 'view-id',
				isCleared: true,
				view: {
					id: 'view-id',
					title: { type: 'plain_text', text: 'Updated title' }
				}
			});
		});

		it('sends viewClosed once when the user leaves while a submit is pending', async () => {
			const submit = deferred();
			jest.mocked(triggerSubmitView).mockReturnValueOnce(submit.promise);
			const navigation = mockNavigation();
			const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
			renderLastHeader(navigation);

			fireEvent.press(screen.getByTestId('submit-modal-uikit'));
			unmount();
			await act(async () => submit.resolve(true));

			expect(triggerCancel).toHaveBeenCalledTimes(1);
			expect(navigation.goBack).not.toHaveBeenCalled();
		});
	});

	it('sends viewClosed only once when the user taps Cancel and the screen unmounts', async () => {
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
		renderLastHeader(navigation);

		await act(async () => fireEvent.press(screen.getByTestId('close-modal-uikit')));
		unmount();

		expect(triggerCancel).toHaveBeenCalledTimes(1);
	});

	describe('when the app closes the modal', () => {
		it('does not send viewClosed after a close stream event', () => {
			const navigation = mockNavigation();
			const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

			act(() =>
				EventEmitter.emit('view-id', {
					type: ModalActions.CLOSE,
					triggerId: 'trigger-2',
					appId: 'app-id'
				})
			);
			unmount();

			expect(triggerCancel).not.toHaveBeenCalled();
		});

		it('does not send viewClosed after a submit the app accepts', async () => {
			jest.mocked(triggerSubmitView).mockResolvedValueOnce(true);
			const navigation = mockNavigation();
			const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
			renderLastHeader(navigation);

			await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));
			unmount();

			expect(triggerCancel).not.toHaveBeenCalled();
		});

		it('does not send viewClosed after a block action that closes the modal', async () => {
			jest.mocked(triggerBlockAction).mockResolvedValueOnce(true);
			const navigation = mockNavigation();
			const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

			await act(() =>
				mockBlockAction({
					actionId: 'action-id',
					value: 'value',
					blockId: 'block-id'
				})
			);
			unmount();

			expect(triggerCancel).not.toHaveBeenCalled();
		});
	});

	it('does not send viewClosed when the app reopens the modal with a new trigger', () => {
		const navigation = mockNavigation();
		const { rerender, unmount } = render(renderModal(modalData('trigger-1'), navigation));

		rerender(renderModal(modalData('trigger-2'), navigation));
		unmount();

		expect(navigation.replace).toHaveBeenCalledTimes(1);
		expect(triggerCancel).not.toHaveBeenCalled();
	});
});
