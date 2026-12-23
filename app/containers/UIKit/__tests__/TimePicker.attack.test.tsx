import DateTimePicker from '@react-native-community/datetimepicker';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { TimePicker, parseTime } from '../TimePicker';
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

const at = (hour: number, minute: number) => new Date(Date.UTC(2024, 2, 10, hour, minute));
const setEvent = (date: Date) => ({ type: 'set', nativeEvent: { timestamp: date.getTime(), utcOffset: 0 } });
const element = { type: 'time_picker', actionId: 'when' } as unknown as IElement;
const label = () => screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel;

const deferred = () => {
	let resolve!: (ok: boolean) => void;
	const promise = new Promise<boolean>(res => {
		resolve = res;
	});
	return { promise, resolve };
};

const renderPicker = (props: Record<string, unknown> = {}) => {
	const base = {
		element,
		action: jest.fn().mockResolvedValue(true),
		loading: false,
		value: '',
		error: '',
		...props
	};
	const view = renderWithActionSheet(<TimePicker {...(base as any)} />);
	return {
		action: base.action as jest.Mock,
		...view,
		rerenderWith: (next: Record<string, unknown>) => view.rerender(<TimePicker {...(base as any)} {...next} />)
	};
};

const open = () => fireEvent.press(screen.getByTestId('uikit-time-picker-when'));
const pick = async (date: Date) => {
	if (!screen.queryByTestId('uikit-time-picker-when-native')) {
		open();
	}
	await act(async () => {
		fireEvent(screen.getByTestId('uikit-time-picker-when-native'), 'onChange', setEvent(date), date);
	});
	const confirm = screen.queryByTestId('uikit-time-picker-when-confirm');
	if (confirm) {
		await act(async () => {
			fireEvent.press(confirm);
		});
	}
};
const nativeProps = () => screen.UNSAFE_getByType(DateTimePicker).props;

describe('TimePicker attack: interleaved actions', () => {
	beforeEach(() => setAndroid(false));

	test('an older failure resolving after a newer success does not overwrite the newer pick', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		renderPicker({ value: '09:30', action });
		open();

		await pick(at(10, 0));
		await pick(at(11, 0));
		await act(async () => second.resolve(true));
		await act(async () => first.resolve(false));

		expect(label()).toBe('11:00 AM');
	});

	test('a newer failure restores the last pick the app accepted, not the one still pending', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		renderPicker({ value: '09:30', action });
		open();

		await pick(at(10, 0));
		await pick(at(11, 0));
		await act(async () => first.resolve(true));
		await act(async () => second.resolve(false));

		expect(label()).toBe('10:00 AM');
	});

	test('when both overlapping picks fail the field shows the time before the first pick', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		renderPicker({ value: '09:30', action });
		open();

		await pick(at(10, 0));
		await pick(at(11, 0));
		await act(async () => second.resolve(false));
		await act(async () => first.resolve(false));

		expect(label()).toBe('9:30 AM');
	});

	test('edge: a server value arriving while an action is pending is not overwritten by that action failing', async () => {
		const pending = deferred();
		const action = jest.fn().mockReturnValueOnce(pending.promise);
		const { rerenderWith } = renderPicker({ value: '09:30', action });
		open();

		await pick(at(10, 0));
		rerenderWith({ value: '18:45', action });
		await act(async () => pending.resolve(false));

		expect(label()).toBe('6:45 PM');
	});

	test('edge: an action failing after unmount does not throw or log', async () => {
		const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
		const pending = deferred();
		const { unmount } = renderPicker({ value: '09:30', action: jest.fn().mockReturnValueOnce(pending.promise) });
		open();
		await pick(at(10, 0));

		unmount();
		await act(async () => pending.resolve(false));

		expect(errorSpy).not.toHaveBeenCalled();
		errorSpy.mockRestore();
	});

	test('edge: tapping the field repeatedly shows one sheet and sends nothing', () => {
		const { action } = renderPicker({ value: '09:30' });

		for (let i = 0; i < 6; i += 1) {
			open();
		}

		expect(screen.getAllByTestId('uikit-time-picker-when-native')).toHaveLength(1);
		expect(action).not.toHaveBeenCalled();
	});

	test('edge: picking while loading still sends exactly one value per pick', async () => {
		const { action } = renderPicker({ value: '09:30', loading: true });
		open();

		await pick(at(10, 0));

		expect(action).toHaveBeenCalledTimes(1);
		expect(action).toHaveBeenCalledWith({ value: '10:00' });
	});
});

describe('TimePicker attack: Android dialog answers', () => {
	beforeEach(() => setAndroid(true));
	afterEach(() => setAndroid(false));

	test('the dialog opens on the shown time again after a cancel', async () => {
		const dialog = mockAndroidDialog();
		renderPicker({ value: '09:30' });
		open();
		await dialog.cancel();

		open();

		const shown = dialog.props().value;
		expect(dialog.open).toHaveBeenCalledTimes(2);
		expect([shown.getUTCHours(), shown.getUTCMinutes()]).toEqual([9, 30]);
	});

	test('a set answer without a date sends nothing and keeps the time', async () => {
		const dialog = mockAndroidDialog();
		const { action } = renderPicker({ value: '09:30' });
		open();

		await dialog.set();

		expect(action).not.toHaveBeenCalled();
		expect(label()).toBe('9:30 AM');
	});
});

describe('TimePicker attack: hostile values', () => {
	beforeEach(() => setAndroid(false));

	test.each([
		['number', 930],
		['object', { value: '09:30' }],
		['array', ['09:30']],
		['boolean', true],
		['null', null]
	])('edge: a non-string value (%s) from the server does not crash and shows no time', (_name, bad) => {
		expect(() => renderPicker({ value: bad })).not.toThrow();
		expect(label()).toBe('Choose a time');
	});

	test.each([
		['fullwidth digits', '０９:３０'],
		['arabic-indic digits', '٠٩:٣٠'],
		['trailing newline', '09:30\n'],
		['non-breaking space', ' 09:30'],
		['fractional seconds', '09:30:15.5'],
		['am/pm suffix', '09:30 PM'],
		['dot separator', '09.30'],
		['hours only with colon', '09:'],
		['plus sign', '+9:30']
	])('parseTime rejects %s', (_name, input) => {
		expect(parseTime(input)).toBeUndefined();
	});

	test('parseTime drops seconds and milliseconds from the date it returns', () => {
		const parsed = parseTime('23:59:59')!;
		expect([parsed.getUTCHours(), parsed.getUTCMinutes(), parsed.getUTCSeconds(), parsed.getUTCMilliseconds()]).toEqual([
			23, 59, 0, 0
		]);
	});
});

describe('TimePicker attack: pending picks', () => {
	beforeEach(() => setAndroid(false));

	test('shows the picked time while its action is still pending', async () => {
		const action = jest.fn().mockReturnValue(new Promise<boolean>(() => {}));
		renderPicker({ value: '09:30', action });
		open();

		await pick(at(14, 5));

		expect(label()).toBe('2:05 PM');
	});

	test('keeps the picked time when the action resolves without a result', async () => {
		const action = jest.fn().mockResolvedValue(undefined);
		renderPicker({ value: '09:30', action });
		open();

		await pick(at(14, 5));

		expect(label()).toBe('2:05 PM');
	});

	test('an older failure while a newer pick is pending keeps showing the newer pick', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		renderPicker({ value: '09:30', action });
		open();

		await pick(at(10, 0));
		await pick(at(11, 0));
		await act(async () => first.resolve(false));

		expect(label()).toBe('11:00 AM');
	});

	test('the iOS sheet shows the spinner wheel', () => {
		renderPicker({ value: '09:30' });
		open();

		expect(nativeProps().display).toBe('spinner');
	});
});
