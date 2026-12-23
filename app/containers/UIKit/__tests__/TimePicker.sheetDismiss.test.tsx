import { useSyncExternalStore, type ReactElement } from 'react';
import { View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TimePicker } from '../TimePicker';
import { type IElement } from '../interfaces';

// hideActionSheet only starts the dismiss animation; the sheet stays mounted until finishDismiss.
let mockSheet: ReactElement | null = null;
const mockListeners = new Set<() => void>();
const mockEmit = () => mockListeners.forEach(listener => listener());

jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({
		showActionSheet: ({ children }: { children: ReactElement }) => {
			mockSheet = children;
			mockEmit();
		},
		hideActionSheet: () => undefined
	})
}));

const Sheet = () =>
	useSyncExternalStore(
		listener => {
			mockListeners.add(listener);
			return () => mockListeners.delete(listener);
		},
		() => mockSheet
	);

const finishDismiss = () =>
	act(() => {
		mockSheet = null;
		mockEmit();
	});

const element = { type: 'time_picker', actionId: 'when' } as unknown as IElement;

const renderPicker = (action: jest.Mock) =>
	render(
		<View>
			<TimePicker element={element} action={action} loading={false} value='09:30' error='' />
			<Sheet />
		</View>
	);

beforeEach(() => {
	mockSheet = null;
});

describe('TimePicker: Confirm while the sheet is dismissing', () => {
	test('a double tap on Confirm sends the pick once', async () => {
		const action = jest.fn().mockResolvedValue(true);
		renderPicker(action);
		fireEvent.press(screen.getByTestId('uikit-time-picker-when'));
		const confirm = screen.getByTestId('uikit-time-picker-when-confirm');

		await act(async () => {
			fireEvent.press(confirm);
			fireEvent.press(confirm);
		});
		await finishDismiss();

		expect(action).toHaveBeenCalledTimes(1);
	});

	test('turning the wheel after Confirm sends nothing more', async () => {
		const action = jest.fn().mockResolvedValue(true);
		renderPicker(action);
		fireEvent.press(screen.getByTestId('uikit-time-picker-when'));
		await act(async () => {
			fireEvent.press(screen.getByTestId('uikit-time-picker-when-confirm'));
		});

		await act(async () => {
			fireEvent(screen.getByTestId('uikit-time-picker-when-native'), 'onValueChange', {}, new Date(Date.UTC(2000, 0, 1, 11, 0)));
			fireEvent.press(screen.getByTestId('uikit-time-picker-when-confirm'));
		});
		await finishDismiss();

		expect(action).toHaveBeenCalledTimes(1);
		expect(action).toHaveBeenCalledWith({ value: '09:30' });
	});
});
