import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import ModalBlockView from '../ModalBlockView';
import { type IEmitUserInteraction, ModalActions } from '~/containers/UIKit/interfaces';
import EventEmitter from '~/lib/methods/helpers/events';
import { mockedStore } from '~/reducers/mockedStore';
import { triggerBlockAction, triggerCancel, triggerSubmitView } from '~/lib/apps/actions';
import { selectServerRequest } from '~/actions/server';

jest.mock(
	'~/containers/KeyboardView',
	() =>
		({ children }: { children: ReactNode }) =>
			children
);

type TAction = { actionId: string; value: unknown; blockId?: string };
let mockBlockAction: (action: TAction) => Promise<void>;
let mockChangeState: (action: TAction) => void;
jest.mock('~/containers/UIKit/MessageBlock', () => ({
	ModalBlockWithContext: ({ action, state }: { action: typeof mockBlockAction; state: typeof mockChangeState }) => {
		mockBlockAction = action;
		mockChangeState = state;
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

const modalData = (triggerId: string, { viewId = 'view-id', close = true }: { viewId?: string; close?: boolean } = {}) => ({
	appId: 'app-id',
	viewId,
	triggerId,
	view: {
		id: viewId,
		title: { type: 'plain_text', text: 'Title' },
		...(close ? { close: { type: 'button', text: { type: 'plain_text', text: 'Cancel' } } } : {}),
		submit: { type: 'button', text: { type: 'plain_text', text: 'Submit' } },
		blocks: [nameInput]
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

const renderLastHeader = (navigation: TNavigation) => {
	const { headerLeft, headerRight } = navigation.setOptions.mock.calls.at(-1)[0];
	render(
		<>
			{headerLeft?.()}
			{headerRight?.()}
		</>
	);
};

const pressCancel = async () => {
	await act(async () => fireEvent.press(screen.getByTestId('close-modal-uikit')));
};

const emit = (viewId: string, payload: object) =>
	act(() => EventEmitter.emit(viewId, payload as unknown as IEmitUserInteraction));

const deferred = () => {
	let resolve: (value: boolean) => void = () => {};
	const promise = new Promise<boolean>(r => {
		resolve = r;
	});
	return { promise, resolve };
};

describe('ModalBlockView viewClosed (attack)', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('Cancel tapped twice sends viewClosed once', async () => {
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
		renderLastHeader(navigation);

		await pressCancel();
		await pressCancel();
		unmount();

		expect(navigation.goBack).toHaveBeenCalledTimes(1);
		expect(triggerCancel).toHaveBeenCalledTimes(1);
	});

	it('Cancel after a stream CLOSE does not send viewClosed', async () => {
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
		renderLastHeader(navigation);

		emit('view-id', { type: ModalActions.CLOSE, appId: 'app-id' });
		await pressCancel();
		unmount();

		expect(triggerCancel).not.toHaveBeenCalled();
	});

	it('Cancel after an accepted submit does not send viewClosed', async () => {
		jest.mocked(triggerSubmitView).mockResolvedValueOnce(true);
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
		renderLastHeader(navigation);

		await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));
		await pressCancel();
		unmount();

		expect(triggerCancel).not.toHaveBeenCalled();
	});

	it('stream CLOSE after unmount does not navigate or cancel again', () => {
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

		unmount();
		emit('view-id', { type: ModalActions.CLOSE, appId: 'app-id' });

		expect(triggerCancel).toHaveBeenCalledTimes(1);
		expect(navigation.goBack).not.toHaveBeenCalled();
	});

	it('block action resolving with close after unmount neither navigates nor cancels twice', async () => {
		const action = deferred();
		jest.mocked(triggerBlockAction).mockReturnValueOnce(action.promise);
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

		let pending: Promise<void> = Promise.resolve();
		act(() => {
			pending = mockBlockAction({ actionId: 'a', value: 'v', blockId: 'b' });
		});
		unmount();
		await act(async () => {
			action.resolve(true);
			await pending;
		});

		expect(triggerCancel).toHaveBeenCalledTimes(1);
		expect(navigation.goBack).not.toHaveBeenCalled();
	});

	it('block action resolving without close after unmount does not cancel twice', async () => {
		const action = deferred();
		jest.mocked(triggerBlockAction).mockReturnValueOnce(action.promise);
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

		let pending: Promise<void> = Promise.resolve();
		act(() => {
			pending = mockBlockAction({ actionId: 'a', value: 'v', blockId: 'b' });
		});
		unmount();
		await act(async () => {
			action.resolve(false);
			await pending;
		});

		expect(triggerCancel).toHaveBeenCalledTimes(1);
	});

	it('unmount sends the values the user edited', () => {
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

		act(() => mockChangeState({ actionId: 'name', value: 'Bob', blockId: 'name-block' }));
		act(() => mockChangeState({ actionId: 'loose', value: 'x' }));
		unmount();

		expect(triggerCancel).toHaveBeenCalledTimes(1);
		expect(jest.mocked(triggerCancel).mock.calls[0][0].view).toHaveProperty('state', {
			'name-block': { name: 'Bob' },
			default: { loose: 'x' }
		});
	});

	it('Cancel sends the values the user edited', async () => {
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
		renderLastHeader(navigation);

		act(() => mockChangeState({ actionId: 'name', value: 'Bob', blockId: 'name-block' }));
		await pressCancel();
		unmount();

		expect(triggerCancel).toHaveBeenCalledTimes(1);
		expect(jest.mocked(triggerCancel).mock.calls[0][0]).toMatchObject({
			appId: 'app-id',
			viewId: 'view-id',
			isCleared: true,
			view: { id: 'view-id', state: { 'name-block': { name: 'Bob' } } }
		});
	});

	it('a block action that keeps the modal open records its value in the viewClosed state', async () => {
		jest.mocked(triggerBlockAction).mockResolvedValueOnce(false);
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

		await act(() => mockBlockAction({ actionId: 'pick', value: 'opt-2', blockId: 'select-block' }));
		unmount();

		expect(jest.mocked(triggerCancel).mock.calls[0][0].view).toHaveProperty('state', {
			'name-block': { name: 'Jane' },
			'select-block': { pick: 'opt-2' }
		});
	});

	it('ERRORS event then back still sends viewClosed once', () => {
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

		emit('view-id', { type: ModalActions.ERRORS, errors: { name: 'required' } });
		unmount();

		expect(triggerCancel).toHaveBeenCalledTimes(1);
		expect(navigation.goBack).not.toHaveBeenCalled();
	});

	it('rejected submit then back sends viewClosed once', async () => {
		jest.mocked(triggerSubmitView).mockResolvedValueOnce(false);
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
		renderLastHeader(navigation);

		await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));
		unmount();

		expect(navigation.goBack).not.toHaveBeenCalled();
		expect(triggerCancel).toHaveBeenCalledTimes(1);
	});

	it('failing submit then back sends viewClosed once', async () => {
		jest.mocked(triggerSubmitView).mockRejectedValueOnce(new Error('timeout'));
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));
		renderLastHeader(navigation);

		await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));
		unmount();

		expect(triggerCancel).toHaveBeenCalledTimes(1);
	});

	it('a view without a close button still sends viewClosed on back', () => {
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1', { close: false }), navigation));
		renderLastHeader(navigation);

		expect(screen.queryByTestId('close-modal-uikit')).toBeNull();
		unmount();

		expect(triggerCancel).toHaveBeenCalledTimes(1);
	});

	it('a rejected triggerCancel does not surface an error', async () => {
		jest.mocked(triggerCancel).mockRejectedValueOnce(new Error('network'));
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

		unmount();
		await act(async () => {});

		expect(triggerCancel).toHaveBeenCalledTimes(1);
	});

	it('the replacement instance sends viewClosed when the user leaves it', () => {
		const navigation = mockNavigation();
		const first = render(renderModal(modalData('trigger-1'), navigation));
		first.rerender(renderModal(modalData('trigger-2'), navigation));
		const [, { data: replacement }] = navigation.replace.mock.calls[0];
		first.unmount();

		const second = render(renderModal(replacement, navigation));
		second.unmount();

		expect(triggerCancel).toHaveBeenCalledTimes(1);
		expect(jest.mocked(triggerCancel).mock.calls[0][0]).toMatchObject({ viewId: 'view-id', isCleared: true });
	});

	it('a stream CLOSE on the replaced viewId closes the replacement without viewClosed', () => {
		const navigation = mockNavigation();
		const first = render(renderModal(modalData('trigger-1'), navigation));
		first.rerender(renderModal(modalData('trigger-2'), navigation));
		first.unmount();
		const second = render(renderModal(modalData('trigger-2'), navigation));

		emit('view-id', { type: ModalActions.CLOSE, appId: 'app-id' });
		second.unmount();

		expect(navigation.goBack).toHaveBeenCalledTimes(1);
		expect(triggerCancel).not.toHaveBeenCalled();
	});

	it('modal.update then unmount sends the updated blocks with the user values', () => {
		const navigation = mockNavigation();
		const { unmount } = render(renderModal(modalData('trigger-1'), navigation));

		act(() => mockChangeState({ actionId: 'name', value: 'Bob', blockId: 'name-block' }));
		emit('view-id', {
			type: ModalActions.UPDATE,
			...modalData('trigger-1'),
			view: { ...modalData('trigger-1').view, title: { type: 'plain_text', text: 'Step 2' } }
		});
		unmount();

		expect(triggerCancel).toHaveBeenCalledTimes(1);
		expect(jest.mocked(triggerCancel).mock.calls[0][0]).toMatchObject({
			viewId: 'view-id',
			view: { id: 'view-id', title: { text: 'Step 2' }, state: { 'name-block': { name: 'Bob' } } }
		});
	});

	it('the app opening a modal with a different viewId does not send viewClosed for the old view', () => {
		const navigation = mockNavigation();
		const { rerender, unmount } = render(renderModal(modalData('trigger-1', { viewId: 'view-a' }), navigation));

		rerender(renderModal(modalData('trigger-2', { viewId: 'view-b' }), navigation));
		unmount();

		expect(navigation.replace).toHaveBeenCalledTimes(1);
		expect(triggerCancel).not.toHaveBeenCalled();
	});

	it('does not send viewClosed to another workspace after a server switch', () => {
		const previousServer = mockedStore.getState().server.server;
		act(() => {
			mockedStore.dispatch(selectServerRequest('https://a.example.com', '7.0.0'));
		});
		const { unmount } = render(renderModal(modalData('trigger-1'), mockNavigation()));

		act(() => {
			mockedStore.dispatch(selectServerRequest('https://b.example.com', '7.0.0'));
		});
		unmount();
		act(() => {
			mockedStore.dispatch(selectServerRequest(previousServer, '7.0.0'));
		});

		expect(triggerCancel).not.toHaveBeenCalled();
	});
});
