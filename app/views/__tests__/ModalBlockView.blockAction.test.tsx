import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import ModalBlockView from '../ModalBlockView';
import EventEmitter from '~/lib/methods/helpers/events';
import { mockedStore } from '~/reducers/mockedStore';
import { triggerBlockAction } from '~/lib/apps/actions';
import { LISTENER } from '~/containers/Toast';
import I18n from '~/i18n';

jest.mock(
	'~/containers/KeyboardView',
	() =>
		({ children }: { children: ReactNode }) =>
			children
);
jest.mock('~/lib/apps/actions', () => ({
	triggerBlockAction: jest.fn(),
	triggerCancel: jest.fn(),
	triggerSubmitView: jest.fn()
}));

const plain = (text: string) => ({ type: 'plain_text', text });

const data = {
	appId: 'app-id',
	viewId: 'view-id',
	triggerId: 'trigger-1',
	view: {
		id: 'view-id',
		title: plain('Title'),
		blocks: [
			{
				type: 'actions',
				blockId: 'actions',
				elements: [{ type: 'button', appId: 'app-id', blockId: 'actions', actionId: 'go', text: plain('Go') }]
			}
		]
	}
};

it('shows one error toast and keeps the modal open when a block action of the modal is rejected', async () => {
	jest.mocked(triggerBlockAction).mockRejectedValueOnce(new Error('offline'));
	const emit = jest.spyOn(EventEmitter, 'emit');
	const navigation = { replace: jest.fn(), setOptions: jest.fn(), goBack: jest.fn() };
	render(
		<Provider store={mockedStore}>
			<ModalBlockView
				theme='light'
				navigation={navigation as any}
				route={{ key: 'modal', name: 'ModalBlockView', params: { data } } as any}
			/>
		</Provider>
	);

	await act(() => fireEvent.press(screen.getByText('Go')));

	const toasts = emit.mock.calls.filter(([event]) => event === LISTENER).map(([, payload]) => payload.message);
	expect(jest.mocked(triggerBlockAction).mock.calls[0][0]).toMatchObject({ actionId: 'go', appId: 'app-id' });
	expect(toasts).toEqual([I18n.t('App_action_error')]);
	expect(navigation.goBack).not.toHaveBeenCalled();
	emit.mockRestore();
});
