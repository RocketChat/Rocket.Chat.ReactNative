import { StrictMode, type ReactElement } from 'react';
import { View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TimePicker } from '../TimePicker';
import { type IElement } from '../interfaces';
import { ActionSheetProvider } from '~/containers/ActionSheet/Provider';

// Like TrueSheet: children render on present() and unmount on didDismiss.
const mockSheet: { finishPresent?: () => void; finishDismiss?: () => void } = {};
jest.mock('@lodev09/react-native-true-sheet', () => {
	const { forwardRef, useImperativeHandle, useState } = require('react');
	const { View: MockView } = require('react-native');
	const MockTrueSheet = forwardRef(
		(
			{ children, onDidPresent, onDidDismiss }: { children: ReactElement; onDidPresent?: () => void; onDidDismiss?: () => void },
			ref: unknown
		) => {
			const [rendered, setRendered] = useState(false);
			useImperativeHandle(ref, () => ({
				present: () => {
					setRendered(true);
					return Promise.resolve();
				},
				dismiss: () => Promise.resolve()
			}));
			mockSheet.finishPresent = () => onDidPresent?.();
			mockSheet.finishDismiss = () => {
				setRendered(false);
				onDidDismiss?.();
			};
			return <MockView>{rendered ? children : null}</MockView>;
		}
	);
	MockTrueSheet.displayName = 'TrueSheet';
	return { __esModule: true, TrueSheet: MockTrueSheet };
});

const at = (hour: number, minute: number) => new Date(Date.UTC(2024, 2, 10, hour, minute));
const el = (actionId: string) => ({ type: 'time_picker', actionId }) as unknown as IElement;
const field = (id: string) => screen.getByTestId(`uikit-time-picker-${id}`);
const label = (id: string) => field(id).props.accessibilityLabel;
const wheel = (id: string) => screen.getByTestId(`uikit-time-picker-${id}-native`);
const wheelTime = () => {
	const value: Date = screen.UNSAFE_getByType(DateTimePicker).props.value;
	return [value.getUTCHours(), value.getUTCMinutes()];
};

const picker = (id: string, value: string, action: jest.Mock, key: string = id) => (
	<TimePicker key={key} element={el(id)} action={action} loading={false} value={value} error='' />
);

const renderSheet = (ui: ReactElement) => {
	const view = render(
		<ActionSheetProvider>
			<View>{ui}</View>
		</ActionSheetProvider>
	);
	return {
		...view,
		rerender: (next: ReactElement) =>
			view.rerender(
				<ActionSheetProvider>
					<View>{next}</View>
				</ActionSheetProvider>
			)
	};
};

const finishPresent = () => act(() => mockSheet.finishPresent?.());
const finishDismiss = async () => {
	await act(() => mockSheet.finishDismiss?.());
	await act(() => {
		jest.runOnlyPendingTimers();
	});
};
const turn = (id: string, date: Date) =>
	act(async () => {
		fireEvent(wheel(id), 'onValueChange', {}, date);
	});
const confirm = (id: string) =>
	act(async () => {
		fireEvent.press(screen.getByTestId(`uikit-time-picker-${id}-confirm`));
	});

beforeEach(() => {
	jest.useFakeTimers();
});
afterEach(() => {
	jest.useRealTimers();
});

describe('TimePicker: iOS sheet with the real ActionSheet provider', () => {
	test('Confirm, dismiss, reopen, Confirm: each Confirm sends once', async () => {
		const a = jest.fn().mockResolvedValue(true);
		renderSheet(picker('a', '09:00', a));
		fireEvent.press(field('a'));
		await finishPresent();
		await turn('a', at(10, 0));
		await confirm('a');
		await finishDismiss();

		fireEvent.press(field('a'));
		await finishPresent();
		await turn('a', at(11, 0));
		await confirm('a');

		expect(a).toHaveBeenCalledTimes(2);
		expect(a).toHaveBeenNthCalledWith(1, { value: '10:00' });
		expect(a).toHaveBeenNthCalledWith(2, { value: '11:00' });
	});

	test('reopening while the confirmed sheet is still dismissing: the next Confirm sends', async () => {
		const a = jest.fn().mockResolvedValue(true);
		renderSheet(picker('a', '09:00', a));
		fireEvent.press(field('a'));
		await finishPresent();
		await confirm('a');
		fireEvent.press(field('a'));
		await finishDismiss();
		await finishPresent();

		expect(wheelTime()).toEqual([9, 0]);
		await turn('a', at(12, 30));
		await confirm('a');

		expect(a).toHaveBeenCalledTimes(2);
		expect(a).toHaveBeenLastCalledWith({ value: '12:30' });
	});

	test("two fields tapped before the sheet finished presenting: the sheet shows the second field's time", async () => {
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		renderSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		await finishPresent();

		expect(wheelTime()).toEqual([18, 0]);
	});

	test("two fields tapped before the sheet finished presenting: Confirm without turning sends the second field's own time", async () => {
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		renderSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		await finishPresent();
		await confirm('b');

		expect(a).not.toHaveBeenCalled();
		expect(b).toHaveBeenCalledWith({ value: '18:00' });
	});

	test('a sheet whose picker was remounted sends nothing on Confirm', async () => {
		const a = jest.fn().mockResolvedValue(true);
		const view = renderSheet(picker('a', '09:00', a, 'k1'));
		fireEvent.press(field('a'));
		await finishPresent();
		view.rerender(picker('a', '09:00', a, 'k2'));
		await turn('a', at(15, 0));
		await confirm('a');

		expect(a).not.toHaveBeenCalled();
		expect(label('a')).toBe('9:00 AM');
	});

	test('StrictMode: Confirm sends once and shows the pick', async () => {
		const a = jest.fn().mockResolvedValue(true);
		render(
			<StrictMode>
				<ActionSheetProvider>
					<View>{picker('a', '09:00', a)}</View>
				</ActionSheetProvider>
			</StrictMode>
		);
		fireEvent.press(field('a'));
		await finishPresent();
		await turn('a', at(21, 5));
		await act(async () => {
			const button = screen.getByTestId('uikit-time-picker-a-confirm');
			fireEvent.press(button);
			fireEvent.press(button);
		});

		expect(a).toHaveBeenCalledTimes(1);
		expect(a).toHaveBeenCalledWith({ value: '21:05' });
		expect(label('a')).toBe('9:05 PM');
	});

	test('an action that throws synchronously on Confirm restores the last accepted time', async () => {
		const a = jest.fn(() => {
			throw new Error('boom');
		});
		renderSheet(picker('a', '09:00', a as unknown as jest.Mock));
		fireEvent.press(field('a'));
		await finishPresent();
		await turn('a', at(10, 0));
		let thrown: unknown;
		await act(async () => {
			try {
				fireEvent.press(screen.getByTestId('uikit-time-picker-a-confirm'));
			} catch (e) {
				thrown = e;
			}
		});
		await act(async () => {
			await Promise.resolve();
		});
		expect(a).toHaveBeenCalledTimes(1);
		expect(label('a')).toBe('9:00 AM');
		expect(String(thrown ?? '')).toBe('');
	});
});
