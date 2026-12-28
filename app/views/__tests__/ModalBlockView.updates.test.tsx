import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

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
let mockChangeState: (action: { actionId: string; value: unknown; blockId: string }) => void;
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

const renderHeaderActions = ({ headerLeft, headerRight }: { headerLeft?: () => ReactNode; headerRight?: () => ReactNode }) =>
	render(
		<>
			{headerLeft?.()}
			{headerRight?.()}
		</>
	);

describe('ModalBlockView values across modal.update', () => {
	const text = (value: string): PlainText => ({ type: 'plain_text', text: value });
	const buttonOf = (label: string): ButtonElement => ({
		type: 'button',
		text: text(label),
		appId: 'app-id',
		blockId: 'header',
		actionId: label
	});
	const field = (blockId: string, actionId: string, initialValue?: string) => ({
		type: 'input',
		blockId,
		label: text(actionId),
		element: { type: 'plain_text_input', actionId, ...(initialValue === undefined ? {} : { initialValue }) }
	});
	const selectField = (blockId: string, actionId: string, initial: string) => ({
		type: 'input',
		blockId,
		label: text(actionId),
		element: {
			type: 'static_select',
			actionId,
			options: [{ text: text(initial), value: initial }],
			initialOption: { text: text(initial), value: initial }
		}
	});

	const updateView = (blocks?: object[]) =>
		({
			type: ModalActions.UPDATE,
			appId: 'app-id',
			viewId: 'view-id',
			triggerId: 'trigger-1',
			view: {
				id: 'view-id',
				appId: 'app-id',
				title: text('Title'),
				close: buttonOf('Cancel'),
				submit: buttonOf('Submit'),
				...(blocks === undefined ? {} : { blocks })
			}
		}) as IEmitUserInteraction;

	const lastHeader = (navigation: TNavigation) => navigation.setOptions.mock.calls.at(-1)[0];

	const openModal = (blocks: object[]) => {
		const navigation = mockNavigation();
		render(renderModal(modalData('trigger-1', blocks), navigation));
		renderHeaderActions(navigation.setOptions.mock.calls[0][0]);
		return navigation;
	};

	const emitUpdate = (blocks: object[]) => act(() => EventEmitter.emit('view-id', updateView(blocks)));

	const applyUpdate = (navigation: TNavigation, blocks: object[]) => {
		emitUpdate(blocks);
		renderHeaderActions(lastHeader(navigation));
	};

	const edit = (actionId: string, value: unknown, blockId: string) => act(() => mockChangeState({ actionId, value, blockId }));

	const submitState = async () => {
		const [submit] = screen.getAllByTestId('submit-modal-uikit').slice(-1);
		await act(() => fireEvent.press(submit));
		return jest.mocked(triggerSubmitView).mock.calls[0][0].payload.view.state;
	};

	const cancelState = async () => {
		const [close] = screen.getAllByTestId('close-modal-uikit').slice(-1);
		await act(() => fireEvent.press(close));
		return (jest.mocked(triggerCancel).mock.calls[0][0].view as { state?: unknown }).state;
	};

	beforeEach(() => {
		jest.mocked(triggerSubmitView).mockClear();
		jest.mocked(triggerCancel).mockClear();
		jest.mocked(triggerBlockAction).mockClear();
	});

	describe('repeated updates', () => {
		it('re-adding a removed field seeds its initialValue, not the value removed with it', async () => {
			const navigation = openModal([field('blk', 'city', 'Rome')]);
			edit('city', 'Paris', 'blk');

			applyUpdate(navigation, []);
			applyUpdate(navigation, [field('blk2', 'city', 'Lyon')]);

			expect(await submitState()).toEqual({ blk2: { city: 'Lyon' } });
		});

		it('re-adding a removed field without an initialValue does not resurrect the removed user value', async () => {
			const navigation = openModal([field('blk', 'city')]);
			edit('city', 'Paris', 'blk');

			applyUpdate(navigation, []);
			applyUpdate(navigation, [field('blk', 'city')]);

			expect(await submitState()).toEqual({});
		});

		it('keeps the right values across a chain of add, remove and re-add updates', async () => {
			const navigation = openModal([field('a-blk', 'a', 'A0')]);
			edit('a', 'Typed', 'a-blk');

			applyUpdate(navigation, [field('a-blk', 'a', 'A1'), field('b-blk', 'b', 'B0')]);
			applyUpdate(navigation, [field('b-blk', 'b', 'B0')]);
			applyUpdate(navigation, [field('a-blk', 'a', 'A2'), field('b-blk', 'b', 'B0')]);

			expect(await submitState()).toEqual({ 'a-blk': { a: 'A2' }, 'b-blk': { b: 'B0' } });
		});

		it('keeps a user edit made between two updates under the blockId of the second update', async () => {
			const navigation = openModal([field('n', 'name', 'X')]);
			applyUpdate(navigation, [field('n', 'name', 'X')]);
			edit('name', 'Ada', 'n');

			applyUpdate(navigation, [field('m', 'name', 'Y'), field('c', 'city', 'Rome')]);

			expect(await submitState()).toEqual({ m: { name: 'Ada' }, c: { city: 'Rome' } });
		});

		it('keeps an error event between edits from changing the values', async () => {
			const navigation = openModal([field('n', 'name', 'Rome')]);
			edit('name', 'Ada', 'n');
			act(() =>
				EventEmitter.emit('view-id', {
					type: ModalActions.ERRORS,
					appId: 'app-id',
					triggerId: 'trigger-1',
					viewId: 'view-id',
					errors: [{ name: 'bad' }]
				})
			);

			applyUpdate(navigation, [field('m', 'name', 'Paris')]);

			expect(await submitState()).toEqual({ m: { name: 'Ada' } });
		});

		it('keeps a value the user set through the action prop of a block', async () => {
			const navigation = openModal([field('n', 'name', 'Rome')]);
			await act(() => mockBlockAction({ actionId: 'name', value: 'Ada', blockId: 'n' }));

			applyUpdate(navigation, [field('m', 'name', 'Paris')]);

			expect(await submitState()).toEqual({ m: { name: 'Ada' } });
		});

		it('cancels with the same rebuilt values as a submit', async () => {
			const navigation = openModal([field('n', 'name', 'Rome'), field('c', 'city', 'Rome')]);
			edit('name', 'Ada', 'n');

			applyUpdate(navigation, [field('m', 'name', 'Paris')]);

			expect(await cancelState()).toEqual({ m: { name: 'Ada' } });
		});

		it('submits nothing after an update with an empty blocks array clears the user values', async () => {
			const navigation = openModal([field('n', 'name', 'Rome')]);
			edit('name', 'Ada', 'n');

			applyUpdate(navigation, []);

			expect(await submitState()).toEqual({});
		});
	});

	describe('falsy values', () => {
		it.each([
			['empty string', ''],
			['zero', 0],
			['false', false],
			['null', null]
		])('keeps a value edited to %s through an update that keeps the field', async (_label, value) => {
			const navigation = openModal([field('n', 'name', 'Rome')]);
			edit('name', value, 'n');

			applyUpdate(navigation, [field('n', 'name', 'Paris')]);

			expect(await submitState()).toEqual({ n: { name: value } });
		});

		it('seeds an empty-string initialValue added by an update', async () => {
			openModal([]);

			emitUpdate([field('n', 'name', '')]);

			expect(await submitState()).toEqual({ n: { name: '' } });
		});
	});

	describe('block shapes', () => {
		it('ignores elements without an actionId and submits the one with it', async () => {
			const navigation = openModal([]);

			applyUpdate(navigation, [
				{
					type: 'actions',
					blockId: 'blk',
					elements: [
						{ type: 'button', text: text('Go') },
						{ type: 'plain_text_input', initialValue: 'ghost' },
						{ type: 'plain_text_input', actionId: 'ok', initialValue: 'OK' }
					]
				}
			]);

			expect(await submitState()).toEqual({ blk: { ok: 'OK' } });
		});

		it('submits an actionId shared by two blocks once, with one value', async () => {
			const navigation = openModal([]);

			applyUpdate(navigation, [field('b1', 'dup', 'X'), field('b2', 'dup', 'Y')]);

			const state = await submitState();
			expect(Object.entries(state).flatMap(([, fields]) => Object.entries(fields as object))).toEqual([['dup', 'Y']]);
		});

		it('seeds a static_select added by an update from its initialOption', async () => {
			const navigation = openModal([]);

			applyUpdate(navigation, [selectField('blk', 'lang', 'it')]);

			expect(await submitState()).toEqual({ blk: { lang: 'it' } });
		});

		it('does not seed a multi-select whose initialOption is an array', async () => {
			const navigation = openModal([]);
			const option = (value: string) => ({ text: text(value), value });

			applyUpdate(navigation, [
				{
					type: 'input',
					blockId: 'blk',
					label: text('tags'),
					element: { type: 'multi_static_select', actionId: 'tags', options: [option('a')], initialOption: [option('a')] }
				}
			]);

			expect(await submitState()).toEqual({});
		});

		it('keeps a multi-select array the user set', async () => {
			const navigation = openModal([]);
			applyUpdate(navigation, [
				{
					type: 'input',
					blockId: 'blk',
					label: text('tags'),
					element: { type: 'multi_static_select', actionId: 'tags', options: [] }
				}
			]);
			edit('tags', ['a', 'b'], 'blk');

			applyUpdate(navigation, [
				{
					type: 'input',
					blockId: 'blk2',
					label: text('tags'),
					element: { type: 'multi_static_select', actionId: 'tags', options: [] }
				}
			]);

			expect(await submitState()).toEqual({ blk2: { tags: ['a', 'b'] } });
		});
	});

	describe('prototype-named actionIds', () => {
		it.each(['constructor', 'toString', 'hasOwnProperty'])(
			'seeds the initialValue of an update-added field named %s',
			async actionId => {
				openModal([]);

				emitUpdate([field('blk', actionId, 'Rome')]);

				expect(await submitState()).toEqual({ blk: { [actionId]: 'Rome' } });
			}
		);
	});

	describe('edits racing an update from a block action', () => {
		it('does not resubmit a field that the update removed while its block action was in flight', async () => {
			openModal([field('n', 'name')]);
			jest.mocked(triggerBlockAction).mockImplementationOnce(async () => {
				EventEmitter.emit('view-id', updateView([field('c', 'city', 'Rome')]));
				return false;
			});

			await act(() => mockBlockAction({ actionId: 'name', value: 'Ada', blockId: 'n' }));

			expect(await submitState()).toEqual({ c: { city: 'Rome' } });
		});

		it('keeps an in-flight edit under the blockId of the update that moved its field', async () => {
			openModal([field('old', 'name')]);
			jest.mocked(triggerBlockAction).mockImplementationOnce(async () => {
				EventEmitter.emit('view-id', updateView([field('new', 'name')]));
				return false;
			});

			await act(() => mockBlockAction({ actionId: 'name', value: 'Ada', blockId: 'old' }));

			expect(await submitState()).toEqual({ new: { name: 'Ada' } });
		});
	});
});
