import { Provider } from 'react-redux';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { MessageBlock, ModalBlockWithContext } from '../MessageBlock';
import { mockedStore } from '~/reducers/mockedStore';
import { renderWithActionSheet } from './testHelpers';

jest.mock('~/containers/ActionSheet/Provider', () => jest.requireActual('./testHelpers').mockActionSheetProvider);

const pickTime = async (testId: string, date: Date) => {
	await act(async () => {
		fireEvent(
			screen.getByTestId(testId),
			'onChange',
			{ type: 'set', nativeEvent: { timestamp: date.getTime(), utcOffset: 0 } },
			date
		);
	});
	const confirm = screen.queryByTestId(`${testId.replace(/-native$/, '')}-confirm`);
	if (confirm) {
		await act(async () => {
			fireEvent.press(confirm);
		});
	}
};

describe('time_picker integration attacks', () => {
	test('a section accessory time_picker routes a pick to the block action, not state', async () => {
		const action = jest.fn().mockResolvedValue(undefined);
		const state = jest.fn();
		const blocks = [
			{
				type: 'section',
				appId: 'app',
				blockId: 'sec',
				text: { type: 'mrkdwn', text: 'Pick' },
				accessory: { type: 'time_picker', actionId: 't' }
			}
		];
		renderWithActionSheet(
			<Provider store={mockedStore}>
				<MessageBlock blocks={blocks} context={{ appId: 'app', rid: 'r', action, state }} />
			</Provider>
		);

		fireEvent.press(screen.getByTestId('uikit-time-picker-t'));
		await pickTime('uikit-time-picker-t-native', new Date(2024, 2, 10, 23, 59));

		expect(action).toHaveBeenCalledTimes(1);
		expect(action).toHaveBeenCalledWith(expect.objectContaining({ blockId: 'sec', appId: 'app', actionId: 't', value: '23:59' }));
		expect(state).not.toHaveBeenCalled();
	});

	test('a modal actions block time_picker routes a pick to the block action as HH:mm', async () => {
		const action = jest.fn().mockResolvedValue(undefined);
		const state = jest.fn();
		const blocks = [{ type: 'actions', appId: 'app', blockId: 'acts', elements: [{ type: 'time_picker', actionId: 't' }] }];
		renderWithActionSheet(
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={blocks} action={action} state={state} values={{}} />
			</Provider>
		);

		fireEvent.press(screen.getByTestId('uikit-time-picker-t'));
		await pickTime('uikit-time-picker-t-native', new Date(2024, 2, 10, 7, 3));

		expect(action).toHaveBeenCalledWith(expect.objectContaining({ blockId: 'acts', actionId: 't', value: '07:03' }));
		expect(state).not.toHaveBeenCalled();
	});

	test('a modal time_picker without blockId still sends a value to state', async () => {
		const state = jest.fn();
		const blocks = [
			{ type: 'input', appId: 'app', label: { type: 'plain_text', text: 'L' }, element: { type: 'time_picker', actionId: 't' } }
		];
		renderWithActionSheet(
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={blocks} state={state} values={{}} />
			</Provider>
		);

		fireEvent.press(screen.getByTestId('uikit-time-picker-t'));
		await pickTime('uikit-time-picker-t-native', new Date(2024, 2, 10, 14, 5));

		expect(state).toHaveBeenCalledWith(expect.objectContaining({ actionId: 't', value: '14:05' }));
	});

	test('a time_picker without actionId renders and sends under the empty action id', async () => {
		const state = jest.fn();
		const blocks = [
			{ type: 'input', appId: 'app', blockId: 'b', label: { type: 'plain_text', text: 'L' }, element: { type: 'time_picker' } }
		];
		renderWithActionSheet(
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={blocks} state={state} values={{}} />
			</Provider>
		);

		fireEvent.press(screen.getByTestId('uikit-time-picker-'));
		await pickTime('uikit-time-picker--native', new Date(2024, 2, 10, 0, 0));

		expect(state).toHaveBeenCalledWith(expect.objectContaining({ blockId: 'b', actionId: '', value: '00:00' }));
	});

	test('a stored empty-string value wins over initialTime and shows no time', () => {
		const blocks = [
			{
				type: 'input',
				appId: 'app',
				blockId: 'b',
				label: { type: 'plain_text', text: 'L' },
				element: { type: 'time_picker', actionId: 't', initialTime: '08:15' }
			}
		];
		renderWithActionSheet(
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={blocks} state={jest.fn()} values={{ t: { value: '', blockId: 'b' } }} />
			</Provider>
		);

		expect(screen.queryByText('8:15 AM')).toBeNull();
	});

	test('a state callback that throws makes the field revert to the previous time', async () => {
		const state = jest.fn().mockImplementation(() => {
			throw new Error('boom');
		});
		const blocks = [
			{
				type: 'input',
				appId: 'app',
				blockId: 'b',
				label: { type: 'plain_text', text: 'L' },
				element: { type: 'time_picker', actionId: 't', initialTime: '08:15' }
			}
		];
		renderWithActionSheet(
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={blocks} state={state} values={{}} />
			</Provider>
		);

		fireEvent.press(screen.getByTestId('uikit-time-picker-t'));
		await pickTime('uikit-time-picker-t-native', new Date(2024, 2, 10, 14, 5));

		expect(screen.getByTestId('uikit-time-picker-t').props.accessibilityLabel).toBe('8:15 AM');
	});
});
