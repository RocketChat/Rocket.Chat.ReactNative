import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import ModalBlockView from '../ModalBlockView';
import { mockedStore } from '~/reducers/mockedStore';
import { triggerSubmitView } from '~/lib/apps/actions';

jest.mock(
	'~/containers/KeyboardView',
	() =>
		({ children }: { children: ReactNode }) =>
			children
);
let mockBlockState: (state: { actionId: string; value: unknown; blockId: string }) => void;
jest.mock('~/containers/UIKit/MessageBlock', () => ({
	ModalBlockWithContext: ({ state }: { state: typeof mockBlockState }) => {
		mockBlockState = state;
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

const modalData = (blocks: object[]) => ({
	appId: 'app-id',
	viewId: 'view-id',
	triggerId: 't',
	view: {
		id: 'view-id',
		title: { type: 'plain_text', text: 'Title' },
		close: { type: 'button', text: { type: 'plain_text', text: 'Cancel' } },
		submit: { type: 'button', text: { type: 'plain_text', text: 'Submit' } },
		blocks
	}
});

const submitState = async (blocks: object[]) => {
	jest.mocked(triggerSubmitView).mockResolvedValueOnce(false);
	const navigation = { replace: jest.fn(), setOptions: jest.fn(), goBack: jest.fn() };
	render(
		<Provider store={mockedStore}>
			<ModalBlockView
				theme='light'
				navigation={navigation as any}
				route={{ key: 'm', name: 'ModalBlockView', params: { data: modalData(blocks) } } as any}
			/>
		</Provider>
	);
	const { headerRight } = navigation.setOptions.mock.calls[0][0];
	render(<>{headerRight()}</>);
	await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));
	return jest.mocked(triggerSubmitView).mock.calls.at(-1)![0].payload.view.state;
};

const label = { type: 'plain_text', text: 'L' };

describe('ModalBlockView time_picker seeding attacks', () => {
	test('a time_picker inside an actions block is seeded from initialTime and its sibling without one is absent', async () => {
		const state = await submitState([
			{
				type: 'actions',
				blockId: 'acts',
				elements: [
					{ type: 'time_picker', actionId: 'a', initialTime: '08:15' },
					{ type: 'time_picker', actionId: 'b' }
				]
			}
		]);

		expect(state).toEqual({ acts: { a: '08:15' } });
	});

	test('an input time_picker with initialTime null is treated as absent', async () => {
		const state = await submitState([
			{ type: 'input', blockId: 'n', label, element: { type: 'time_picker', actionId: 't', initialTime: null } },
			{ type: 'input', blockId: 'k', label, element: { type: 'time_picker', actionId: 'k', initialTime: '07:00' } }
		]);

		expect(state).toEqual({ k: { k: '07:00' } });
	});

	test('an invalid initialTime is not submitted', async () => {
		const state = await submitState([
			{ type: 'input', blockId: 'x', label, element: { type: 'time_picker', actionId: 't', initialTime: '25:00' } },
			{ type: 'input', blockId: 'y', label, element: { type: 'time_picker', actionId: 'u', initialTime: '9h30' } }
		]);

		expect(state).toEqual({});
	});

	test('a pick on one time_picker replaces only its own seed', async () => {
		jest.mocked(triggerSubmitView).mockResolvedValueOnce(false);
		const navigation = { replace: jest.fn(), setOptions: jest.fn(), goBack: jest.fn() };
		render(
			<Provider store={mockedStore}>
				<ModalBlockView
					theme='light'
					navigation={navigation as any}
					route={
						{
							key: 'm',
							name: 'ModalBlockView',
							params: {
								data: modalData([
									{ type: 'input', blockId: 'b', label, element: { type: 'time_picker', actionId: 'p', initialTime: '08:15' } },
									{ type: 'input', blockId: 'b', label, element: { type: 'time_picker', actionId: 'q', initialTime: '09:15' } }
								])
							}
						} as any
					}
				/>
			</Provider>
		);
		render(<>{navigation.setOptions.mock.calls[0][0].headerRight()}</>);

		await act(async () => mockBlockState({ blockId: 'b', actionId: 'p', value: '00:00' }));
		await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));

		expect(jest.mocked(triggerSubmitView).mock.calls.at(-1)![0].payload.view.state).toEqual({ b: { p: '00:00', q: '09:15' } });
	});
});
