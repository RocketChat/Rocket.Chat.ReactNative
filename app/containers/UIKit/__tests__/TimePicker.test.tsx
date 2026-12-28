import { ActivityIndicator } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { act, fireEvent, screen } from '@testing-library/react-native';

import dayjs from '~/lib/dayjs';
import { themes } from '~/lib/constants/colors';
import { TimePicker, toTimeValue } from '../TimePicker';
import { parseTime } from '../utils';
import { type IElement } from '../interfaces';
import { mockAndroidDialog, renderWithActionSheet } from './testHelpers';

jest.mock('~/containers/ActionSheet/Provider', () => jest.requireActual('./testHelpers').mockActionSheetProvider);

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	__esModule: true,
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	isAndroid: false
}));

const deviceInfoMock = jest.requireMock('~/lib/methods/helpers/deviceInfo');
const setAndroid = (value: boolean) => {
	deviceInfoMock.isAndroid = value;
};

const VALUE_FORMAT = /^([01]\d|2[0-3]):[0-5]\d$/;
const pad = (n: number) => String(n).padStart(2, '0');
const at = (hour: number, minute: number) => new Date(Date.UTC(2024, 2, 10, hour, minute));
const setEvent = (date: Date) => ({
	type: 'set',
	nativeEvent: { timestamp: date.getTime(), utcOffset: 0 }
});

describe('UIKit TimePicker helpers', () => {
	test('toTimeValue and parseTime round-trip every minute of the day', () => {
		for (let hour = 0; hour < 24; hour += 1) {
			for (let minute = 0; minute < 60; minute += 1) {
				const expected = `${pad(hour)}:${pad(minute)}`;
				expect(toTimeValue(at(hour, minute))).toBe(expected);
				expect(expected).toMatch(VALUE_FORMAT);

				const forms = [expected, `${hour}:${pad(minute)}`, `${pad(hour)}:${pad(minute)}:00`, `${pad(hour)}:${pad(minute)}:59`];
				forms.forEach(form => {
					const parsed = parseTime(form);
					expect(parsed).toBeInstanceOf(Date);
					expect(parsed?.getUTCHours()).toBe(hour);
					expect(parsed?.getUTCMinutes()).toBe(minute);
					expect(parsed?.getUTCSeconds()).toBe(0);
					expect(parsed?.getUTCMilliseconds()).toBe(0);
				});
				const roundTrip = parseTime(toTimeValue(at(hour, minute)));
				expect(roundTrip?.getUTCHours()).toBe(hour);
				expect(roundTrip?.getUTCMinutes()).toBe(minute);
			}
		}
	});

	test('parseTime rejects every out-of-range hour and minute', () => {
		for (let hour = 24; hour <= 99; hour += 1) {
			expect(parseTime(`${hour}:00`)).toBeUndefined();
			expect(parseTime(`${hour}:30:00`)).toBeUndefined();
		}
		for (let minute = 60; minute <= 99; minute += 1) {
			expect(parseTime(`09:${minute}`)).toBeUndefined();
			expect(parseTime(`9:${minute}:00`)).toBeUndefined();
		}
	});

	test.each([
		[''],
		[' 09:30'],
		['09:30 '],
		['9'],
		['09:3'],
		['0930'],
		['ab:cd'],
		['-1:00'],
		['09:30:60'],
		['09:30:6'],
		['009:30'],
		['09:30:'],
		['09:30:15:00'],
		['09-30'],
		['Invalid Date'],
		[undefined]
	])('parseTime(%p) gives no time', input => {
		expect(parseTime(input)).toBeUndefined();
	});
});

const baseElement = (overrides: Record<string, unknown> = {}) =>
	({
		type: 'time_picker',
		actionId: 'when',
		...overrides
	}) as unknown as IElement;

const renderPicker = ({
	element = baseElement(),
	action = jest.fn().mockResolvedValue(true),
	loading = false,
	value = '',
	error = ''
}: Partial<{
	element: IElement;
	action: jest.Mock;
	loading: boolean;
	value: string;
	error: string;
}> = {}) => {
	const props = { element, action, loading, value, error };
	const view = renderWithActionSheet(<TimePicker {...props} />);
	return {
		action,
		...view,
		rerenderWith: (next: Partial<typeof props>) => view.rerender(<TimePicker {...props} {...next} />)
	};
};

const openPicker = (id = 'when') => fireEvent.press(screen.getByTestId(`uikit-time-picker-${id}`));
const pick = async (event: object, date: Date, id = 'when') => {
	if (!screen.queryByTestId(`uikit-time-picker-${id}-native`)) {
		await act(async () => {
			openPicker(id);
		});
	}
	await act(async () => {
		fireEvent(screen.getByTestId(`uikit-time-picker-${id}-native`), 'onChange', event, date);
	});
	const confirm = screen.queryByTestId(`uikit-time-picker-${id}-confirm`);
	if (confirm) {
		await act(async () => {
			fireEvent.press(confirm);
		});
	}
};

describe('UIKit TimePicker', () => {
	beforeEach(() => {
		setAndroid(false);
	});

	describe('field', () => {
		test('renders a tappable button field with a clock icon', () => {
			renderPicker();

			const field = screen.getByTestId('uikit-time-picker-when');
			expect(field).toBeOnTheScreen();
			expect(field.props.accessibilityRole).toBe('button');
			expect(screen.UNSAFE_queryAllByProps({ name: 'clock' }).length).toBeGreaterThan(0);
		});

		test('shows the initialTime formatted for the locale', () => {
			renderPicker({
				element: baseElement({ initialTime: '09:30' }),
				value: '09:30'
			});

			expect(screen.getByText('9:30 AM')).toBeOnTheScreen();
			expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('9:30 AM');
		});

		test('shows the stored value in a 24-hour locale as 14:05', () => {
			const previous = dayjs.locale();
			dayjs.locale('pt-br');
			try {
				renderPicker({
					element: baseElement(),
					value: '14:05'
				});
				expect(screen.getByText('14:05')).toBeOnTheScreen();
			} finally {
				dayjs.locale(previous);
			}
		});

		test('shows the placeholder when there is no time', () => {
			renderPicker({
				element: baseElement({
					placeholder: { type: 'plain_text', text: 'Pick a time' }
				})
			});

			expect(screen.getByText('Pick a time')).toBeOnTheScreen();
			expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('Pick a time');
		});

		test('edge: no placeholder and no time shows no time, uses the fallback label and is still tappable', () => {
			renderPicker();

			expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('Choose a time');
			expect(screen.UNSAFE_queryAllByProps({ name: 'clock' }).length).toBeGreaterThan(0);
			openPicker();
			expect(screen.getByTestId('uikit-time-picker-when-native')).toBeOnTheScreen();
		});

		test.each([['25:00'], ['12:60'], ['abc'], ['']])('edge: invalid time %p shows the placeholder, never Invalid Date', bad => {
			renderPicker({
				element: baseElement({
					initialTime: bad,
					placeholder: { type: 'plain_text', text: 'Pick a time' }
				}),
				value: bad
			});

			expect(screen.getByText('Pick a time')).toBeOnTheScreen();
			expect(screen.queryByText(/Invalid/)).toBeNull();
		});

		test.each([['25:00'], ['12:60'], ['abc'], ['']])(
			'edge: invalid time %p without placeholder shows no time and the fallback label',
			bad => {
				renderPicker({
					element: baseElement({ initialTime: bad }),
					value: bad
				});

				expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('Choose a time');
				expect(screen.queryByText(/Invalid/)).toBeNull();
			}
		);

		test('edge: a time with seconds shows only hours and minutes', () => {
			renderPicker({
				element: baseElement({ initialTime: '09:30:15' }),
				value: '09:30:15'
			});

			expect(screen.getByText('9:30 AM')).toBeOnTheScreen();
		});

		test('edge: a single-digit hour is shown as that time', () => {
			renderPicker({
				element: baseElement({ initialTime: '9:05' }),
				value: '9:05'
			});

			expect(screen.getByText('9:05 AM')).toBeOnTheScreen();
		});

		test('edge: a changed value prop (modal.update) replaces the shown time', () => {
			const { rerenderWith } = renderPicker({ value: '09:30' });
			expect(screen.getByText('9:30 AM')).toBeOnTheScreen();

			rerenderWith({ value: '18:45' });

			expect(screen.getByText('6:45 PM')).toBeOnTheScreen();
			expect(screen.queryByText('9:30 AM')).toBeNull();
		});

		test('edge: loading replaces the clock icon with an activity indicator', () => {
			renderPicker({ loading: true });

			expect(screen.UNSAFE_queryByType(ActivityIndicator)).not.toBeNull();
			expect(screen.UNSAFE_queryAllByProps({ name: 'clock' })).toHaveLength(0);
		});

		test('edge: not loading shows no activity indicator', () => {
			renderPicker({ loading: false });

			expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull();
		});

		test('edge: error colours the shown time as danger', () => {
			renderPicker({
				element: baseElement({ initialTime: '09:30' }),
				value: '09:30',
				error: 'Required'
			});

			const style = screen.getByText('9:30 AM').props.style;
			expect(JSON.stringify(style)).toContain(themes.light.fontDanger);
		});

		test('edge: a missing actionId is treated as an empty id', () => {
			renderPicker({ element: baseElement({ actionId: undefined }) });

			expect(screen.getByTestId('uikit-time-picker-')).toBeOnTheScreen();
		});
	});

	describe('native picker', () => {
		test('is hidden until the field is tapped', () => {
			renderPicker();

			expect(screen.queryByTestId('uikit-time-picker-when-native')).toBeNull();
		});

		test('tapping the field shows the native picker in time mode', () => {
			renderPicker({ value: '09:30' });

			openPicker();

			expect(screen.getByTestId('uikit-time-picker-when-native')).toBeOnTheScreen();
			expect(screen.UNSAFE_getByType(DateTimePicker).props.mode).toBe('time');
			expect(screen.UNSAFE_getByType(DateTimePicker).props.display).toBe('spinner');
		});

		test('the native picker starts on the shown time', () => {
			renderPicker({ value: '09:30' });

			openPicker();

			const picked = screen.UNSAFE_getByType(DateTimePicker).props.value as Date;
			expect(picked.getUTCHours()).toBe(9);
			expect(picked.getUTCMinutes()).toBe(30);
		});
	});

	describe('picking', () => {
		test.each([
			['14:05', at(14, 5)],
			['00:00', at(0, 0)],
			['23:59', at(23, 59)],
			['09:05', at(9, 5)]
		])('confirming %s sends exactly that zero-padded value once and shows it', async (expected, date) => {
			const { action } = renderPicker({ value: '08:15' });
			openPicker();

			await pick(setEvent(date), date);

			expect(action).toHaveBeenCalledTimes(1);
			expect(action).toHaveBeenCalledWith({ value: expected });
			expect(expected).toMatch(VALUE_FORMAT);
			expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe(dayjs.utc(date).format('LT'));
		});

		test('seconds and milliseconds of the picked date never reach the value', async () => {
			const { action } = renderPicker();
			openPicker();
			const date = new Date(Date.UTC(2024, 5, 30, 7, 3, 59, 999));

			await pick(setEvent(date), date);

			expect(action).toHaveBeenCalledWith({ value: '07:03' });
		});

		test('a failed action restores the previous time', async () => {
			const action = jest.fn().mockResolvedValue(false);
			renderPicker({ value: '09:30', action });
			openPicker();

			await pick(setEvent(at(14, 5)), at(14, 5));

			expect(action).toHaveBeenCalledWith({ value: '14:05' });
			expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('9:30 AM');
		});

		test('a failed action with no previous time goes back to the placeholder', async () => {
			const action = jest.fn().mockResolvedValue(false);
			renderPicker({
				element: baseElement({
					placeholder: { type: 'plain_text', text: 'Pick a time' }
				}),
				action
			});
			openPicker();

			await pick(setEvent(at(14, 5)), at(14, 5));

			expect(screen.getByText('Pick a time')).toBeOnTheScreen();
		});

		test('edge: on iOS turning the wheel sends nothing until Confirm, which sends the last time and closes the sheet', async () => {
			setAndroid(false);
			const { action } = renderPicker({ value: '09:30' });
			openPicker();

			await act(async () => {
				fireEvent(screen.getByTestId('uikit-time-picker-when-native'), 'onChange', setEvent(at(10, 0)), at(10, 0));
				fireEvent(screen.getByTestId('uikit-time-picker-when-native'), 'onChange', setEvent(at(10, 1)), at(10, 1));
			});
			expect(action).not.toHaveBeenCalled();

			await act(async () => fireEvent.press(screen.getByTestId('uikit-time-picker-when-confirm')));

			expect(action).toHaveBeenCalledTimes(1);
			expect(action).toHaveBeenCalledWith({ value: '10:01' });
			expect(screen.queryByTestId('uikit-time-picker-when-native')).toBeNull();
			expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('10:01 AM');
		});

		test('edge: on iOS confirming without turning the wheel sends the time it opened on', async () => {
			setAndroid(false);
			const { action } = renderPicker({ value: '09:30' });
			openPicker();

			await act(async () => fireEvent.press(screen.getByTestId('uikit-time-picker-when-confirm')));

			expect(action).toHaveBeenCalledWith({ value: '09:30' });
		});

		test('edge: on Android a confirmed pick sends once', async () => {
			setAndroid(true);
			const dialog = mockAndroidDialog();
			const { action } = renderPicker({ value: '09:30' });
			openPicker();

			await dialog.set(at(14, 5));

			expect(dialog.open).toHaveBeenCalledTimes(1);
			expect(action).toHaveBeenCalledTimes(1);
			expect(action).toHaveBeenCalledWith({ value: '14:05' });
		});

		test('the Android dialog opens in time mode, in UTC, on the shown time', () => {
			setAndroid(true);
			const dialog = mockAndroidDialog();
			renderPicker({ value: '09:30' });

			openPicker();

			const { mode, timeZoneName, value } = dialog.props();
			expect(mode).toBe('time');
			expect(timeZoneName).toBe('UTC');
			expect([value.getUTCHours(), value.getUTCMinutes()]).toEqual([9, 30]);
		});

		test('cancelling the Android dialog sends nothing and keeps the time', async () => {
			setAndroid(true);
			const dialog = mockAndroidDialog();
			const { action } = renderPicker({ value: '09:30' });
			openPicker();

			await dialog.cancel();

			expect(action).not.toHaveBeenCalled();
			expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('9:30 AM');
		});

		test('cancelling with no previous time keeps the field empty', async () => {
			setAndroid(true);
			const dialog = mockAndroidDialog();
			const { action } = renderPicker();
			openPicker();

			await dialog.cancel();

			expect(action).not.toHaveBeenCalled();
			expect(screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel).toBe('Choose a time');
		});

		test('a pick after a cancel still sends exactly once', async () => {
			setAndroid(true);
			const dialog = mockAndroidDialog();
			const { action } = renderPicker({ value: '09:30' });
			openPicker();
			await dialog.cancel();

			openPicker();
			await dialog.set(at(16, 20));

			expect(action).toHaveBeenCalledTimes(1);
			expect(action).toHaveBeenCalledWith({ value: '16:20' });
		});

		test('unmounting while its Android dialog is open dismisses the dialog', () => {
			setAndroid(true);
			const dialog = mockAndroidDialog();
			const { unmount } = renderPicker({ value: '09:30' });
			openPicker();

			unmount();

			expect(dialog.dismiss).toHaveBeenCalledWith('time');
		});

		test('unmounting after its Android dialog was answered leaves other dialogs alone', async () => {
			setAndroid(true);
			const dialog = mockAndroidDialog();
			const { unmount } = renderPicker({ value: '09:30' });
			openPicker();
			await dialog.cancel();

			unmount();

			expect(dialog.dismiss).not.toHaveBeenCalled();
		});

		test('unmounting after its Android dialog was set does not dismiss', async () => {
			setAndroid(true);
			const dialog = mockAndroidDialog();
			const { unmount } = renderPicker({ value: '09:30' });
			openPicker();
			await dialog.set(at(10, 0));

			unmount();

			expect(dialog.dismiss).not.toHaveBeenCalled();
		});

		test('a dismiss that rejects is not left unhandled', async () => {
			setAndroid(true);
			const dialog = mockAndroidDialog();
			dialog.dismiss.mockImplementation(() => Promise.reject(new Error('no dialog')));
			const unhandled = jest.fn();
			process.on('unhandledRejection', unhandled);
			const { unmount } = renderPicker({ value: '09:30' });
			openPicker();

			unmount();
			await new Promise(resolve => setImmediate(resolve));
			process.off('unhandledRejection', unhandled);

			expect(dialog.dismiss).toHaveBeenCalledWith('time');
			expect(unhandled).not.toHaveBeenCalled();
		});
	});
});
