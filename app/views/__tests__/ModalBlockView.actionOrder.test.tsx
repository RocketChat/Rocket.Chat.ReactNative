import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import ModalBlockView from '../ModalBlockView';
import { mockedStore } from '~/reducers/mockedStore';
import { triggerBlockAction, triggerSubmitView } from '~/lib/apps/actions';

jest.mock(
	'~/containers/KeyboardView',
	() =>
		({ children }: { children: ReactNode }) =>
			children
);

type TAction = { actionId: string; value: unknown; blockId: string };
let mockBlockAction: (action: TAction) => Promise<void>;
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
		Item: ({ onPress, testID }: { onPress: () => void; testID: string }) => ReactActual.createElement('Item', { onPress, testID })
	};
});
jest.mock('~/lib/apps/actions', () => ({
	triggerBlockAction: jest.fn(),
	triggerCancel: jest.fn(),
	triggerSubmitView: jest.fn()
}));

const deferred = () => {
	let resolve!: (close: boolean) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<boolean>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

const renderModal = () => {
	const navigation = { replace: jest.fn(), setOptions: jest.fn(), goBack: jest.fn() };
	const data = {
		appId: 'app-id',
		viewId: 'view-id',
		triggerId: 't',
		view: {
			id: 'view-id',
			title: { type: 'plain_text', text: 'Title' },
			submit: { type: 'button', text: { type: 'plain_text', text: 'Submit' } },
			blocks: [{ type: 'actions', blockId: 'acts', elements: [{ type: 'time_picker', actionId: 'when' }] }]
		}
	};
	render(
		<Provider store={mockedStore}>
			<ModalBlockView
				theme='light'
				navigation={navigation as any}
				route={{ key: 'm', name: 'ModalBlockView', params: { data } } as any}
			/>
		</Provider>
	);
	return navigation;
};

const submittedState = async (navigation: ReturnType<typeof renderModal>) => {
	jest.mocked(triggerSubmitView).mockResolvedValueOnce(false);
	const { headerRight } = navigation.setOptions.mock.calls.at(-1)[0];
	render(<>{headerRight()}</>);
	await act(async () => fireEvent.press(screen.getByTestId('submit-modal-uikit')));
	return jest.mocked(triggerSubmitView).mock.calls.at(-1)![0].payload.view.state;
};

describe('ModalBlockView: block action responses settling out of order', () => {
	beforeEach(() => jest.clearAllMocks());

	test('an older response settling after a newer one keeps the newer value', async () => {
		const older = deferred();
		const newer = deferred();
		jest.mocked(triggerBlockAction).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
		const navigation = renderModal();

		const first = mockBlockAction({ actionId: 'when', value: '10:00', blockId: 'acts' });
		const second = mockBlockAction({ actionId: 'when', value: '11:00', blockId: 'acts' });
		await act(async () => {
			newer.resolve(false);
			await second;
		});
		await act(async () => {
			older.resolve(false);
			await first;
		});

		expect(await submittedState(navigation)).toEqual({ acts: { when: '11:00' } });
	});

	test('an older response settling after a newer one failed keeps the older value', async () => {
		const older = deferred();
		const newer = deferred();
		jest.mocked(triggerBlockAction).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
		const navigation = renderModal();

		const first = mockBlockAction({ actionId: 'when', value: '10:00', blockId: 'acts' });
		const second = mockBlockAction({ actionId: 'when', value: '11:00', blockId: 'acts' });
		await act(async () => {
			newer.reject(new Error('rejected'));
			await second.catch(() => undefined);
		});
		await act(async () => {
			older.resolve(false);
			await first;
		});

		expect(await submittedState(navigation)).toEqual({ acts: { when: '10:00' } });
	});

	test('responses for different actions are stored independently', async () => {
		const a = deferred();
		const b = deferred();
		jest.mocked(triggerBlockAction).mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
		const navigation = renderModal();

		const first = mockBlockAction({ actionId: 'when', value: '10:00', blockId: 'acts' });
		const second = mockBlockAction({ actionId: 'other', value: '11:00', blockId: 'acts' });
		await act(async () => {
			b.resolve(false);
			await second;
		});
		await act(async () => {
			a.resolve(false);
			await first;
		});

		expect(await submittedState(navigation)).toEqual({ acts: { when: '10:00', other: '11:00' } });
	});

	test.each([['__proto__'], ['constructor'], ['toString']])(
		"an action named %p doesn't break sequencing for an action named 'sent'",
		async actionId => {
			jest.mocked(triggerBlockAction).mockResolvedValue(false);
			const navigation = renderModal();

			await act(() => mockBlockAction({ actionId, value: '10:00', blockId: 'acts' }));
			await act(() => mockBlockAction({ actionId: 'sent', value: '11:00', blockId: 'acts' }));

			expect(Object.prototype).not.toHaveProperty('sent');
			const state = await submittedState(navigation);
			expect(state.acts.sent).toBe('11:00');
		}
	);
});
