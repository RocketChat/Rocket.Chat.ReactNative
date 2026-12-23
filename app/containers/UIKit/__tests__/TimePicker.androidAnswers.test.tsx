import { StrictMode } from 'react';
import { DateTimePickerAndroid, type AndroidNativeProps } from '@react-native-community/datetimepicker';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { TimePicker } from '../TimePicker';
import { type IElement } from '../interfaces';
import { renderWithActionSheet } from './testHelpers';

jest.mock('~/containers/ActionSheet/Provider', () => jest.requireActual('./testHelpers').mockActionSheetProvider);

jest.mock('~/lib/methods/helpers/deviceInfo', () => ({
	__esModule: true,
	...jest.requireActual('~/lib/methods/helpers/deviceInfo'),
	isAndroid: true
}));

const at = (hour: number, minute: number) => new Date(Date.UTC(2024, 2, 10, hour, minute));
const el = (actionId: string) => ({ type: 'time_picker', actionId }) as unknown as IElement;
const field = (id: string) => screen.getByTestId(`uikit-time-picker-${id}`);
const label = (id: string) => field(id).props.accessibilityLabel;

const picker = (id: string, value: string, action: jest.Mock, key: string = id) => (
	<TimePicker key={key} element={el(id)} action={action} loading={false} value={value} error='' />
);

type TEvent = 'set' | 'dismissed' | 'neutralButtonPressed';

// One dialog at a time; a second open only updates the shown dialog and is never answered.
// Answers, including the one dismiss() causes, are queued until deliver().
const nativeDialog = () => {
	let shown: { props: AndroidNativeProps; args: AndroidNativeProps } | null = null;
	const inFlight: (() => void)[] = [];
	const answer = (props: AndroidNativeProps, type: TEvent, date: Date) => {
		inFlight.push(() =>
			props.onChange?.({ type, nativeEvent: { timestamp: date.getTime(), utcOffset: 0 } }, type === 'set' ? date : props.value)
		);
	};
	const open = jest.spyOn(DateTimePickerAndroid, 'open').mockImplementation(props => {
		if (shown) {
			shown.args = props;
			return;
		}
		shown = { props, args: props };
	});
	const dismiss = jest.spyOn(DateTimePickerAndroid, 'dismiss').mockImplementation(() => {
		const current = shown;
		shown = null;
		if (current) {
			answer(current.props, 'dismissed', current.props.value);
		}
		return Promise.resolve(Boolean(current));
	});
	const user = (type: TEvent, date?: Date) => {
		const current = shown;
		shown = null;
		if (current) {
			answer(current.props, type, date ?? current.args.value);
		}
	};
	const deliver = () =>
		act(async () => {
			while (inFlight.length) {
				inFlight.shift()?.();
			}
			await Promise.resolve();
		});
	return {
		open,
		dismiss,
		isShown: () => shown !== null,
		shownValue: () => shown?.args.value,
		userSet: (date: Date) => user('set', date),
		userCancel: () => user('dismissed'),
		userNeutral: () => user('neutralButtonPressed'),
		deliver,
		set: async (date: Date) => {
			user('set', date);
			await deliver();
		}
	};
};

afterEach(() => {
	jest.restoreAllMocks();
});

describe('TimePicker: Android answers that reach JS late', () => {
	test('open A, open B, answer, open A again, unmount B: A keeps its dialog and gets its answer', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		await native.set(at(19, 0));
		expect(b).toHaveBeenCalledTimes(1);

		fireEvent.press(field('a'));
		view.rerender(<>{[picker('a', '09:00', a)]}</>);
		await native.deliver();
		expect(native.isShown()).toBe(true);

		await native.set(at(7, 15));
		expect(a).toHaveBeenCalledTimes(1);
		expect(a).toHaveBeenCalledWith({ value: '07:15' });
		expect(b).toHaveBeenCalledTimes(1);
	});

	test("a removed picker's late dismissal does not steal the answer of a dialog another picker opened", async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));

		view.rerender(<>{[picker('b', '18:00', b)]}</>);
		expect(native.dismiss).toHaveBeenCalledTimes(1);
		fireEvent.press(field('b'));
		await native.deliver();
		expect(native.isShown()).toBe(true);

		await native.set(at(20, 45));
		expect(a).not.toHaveBeenCalled();
		expect(b).toHaveBeenCalledTimes(1);
		expect(b).toHaveBeenCalledWith({ value: '20:45' });
	});

	test("a removed picker's late dismissal does not keep the next owner's dialog open when that owner is removed", async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		view.rerender(<>{[picker('b', '18:00', b)]}</>);
		fireEvent.press(field('b'));
		await native.deliver();

		view.rerender(<></>);

		expect(native.dismiss).toHaveBeenCalledTimes(2);
		expect(native.isShown()).toBe(false);
	});

	test('remounting the same picker: the new instance owns the dialog it opens', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a, 'k1')]}</>);
		fireEvent.press(field('a'));

		view.rerender(<>{[picker('a', '09:00', a, 'k2')]}</>);
		fireEvent.press(field('a'));
		await native.deliver();

		await native.set(at(11, 11));
		expect(a).toHaveBeenCalledTimes(1);
		expect(a).toHaveBeenCalledWith({ value: '11:11' });
		expect(label('a')).toBe('11:11 AM');
	});

	test('a set answered after its owner unmounted sends nothing', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a)]}</>);
		fireEvent.press(field('a'));
		native.userSet(at(10, 0));

		view.rerender(<></>);
		await native.deliver();

		expect(a).not.toHaveBeenCalled();
	});

	test('a set answered after its owner unmounted is not delivered to a picker that opened a dialog meanwhile', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		native.userSet(at(10, 0));

		view.rerender(<>{[picker('b', '18:00', b)]}</>);
		fireEvent.press(field('b'));
		await native.deliver();

		expect(a).not.toHaveBeenCalled();
		expect(b).not.toHaveBeenCalled();
		expect(label('b')).toBe('6:00 PM');
	});

	test('a set answered after its owner was remounted is not sent by the new instance', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a, 'k1')]}</>);
		fireEvent.press(field('a'));
		native.userSet(at(10, 0));

		view.rerender(<>{[picker('a', '09:00', a, 'k2')]}</>);
		fireEvent.press(field('a'));
		await native.deliver();

		expect(a).not.toHaveBeenCalled();
		expect(native.isShown()).toBe(true);
	});

	test('neutral button on a folded dialog sends nothing to either picker', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		native.userNeutral();
		await native.deliver();

		expect(a).not.toHaveBeenCalled();
		expect(b).not.toHaveBeenCalled();

		fireEvent.press(field('a'));
		await native.set(at(8, 8));
		expect(a).toHaveBeenCalledWith({ value: '08:08' });
		expect(b).not.toHaveBeenCalled();
	});

	test('double tap on the same field then set sends once', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		renderWithActionSheet(<>{[picker('a', '09:00', a)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('a'));
		await native.set(at(8, 30));
		expect(a).toHaveBeenCalledTimes(1);
	});
});

describe('TimePicker: Android under StrictMode', () => {
	test('StrictMode double effects: a set is sent once and shown', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		renderWithActionSheet(<StrictMode>{picker('a', '09:00', a)}</StrictMode>);
		expect(native.dismiss).not.toHaveBeenCalled();
		fireEvent.press(field('a'));
		await native.set(at(13, 37));
		expect(a).toHaveBeenCalledTimes(1);
		expect(a).toHaveBeenCalledWith({ value: '13:37' });
		expect(label('a')).toBe('1:37 PM');
	});

	test('StrictMode: unmounting the owner dismisses its dialog', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<StrictMode>{picker('a', '09:00', a)}</StrictMode>);
		fireEvent.press(field('a'));
		view.rerender(<StrictMode>{null}</StrictMode>);
		expect(native.dismiss).toHaveBeenCalledTimes(1);
		expect(native.isShown()).toBe(false);
	});
});

describe('TimePicker: Android actions that throw or reject', () => {
	test('an action that throws synchronously restores the last accepted time', async () => {
		const native = nativeDialog();
		const a = jest.fn(() => {
			throw new Error('boom');
		});
		renderWithActionSheet(<>{[picker('a', '09:00', a as unknown as jest.Mock)]}</>);
		fireEvent.press(field('a'));
		let thrown: unknown;
		await native.set(at(10, 0)).catch(e => {
			thrown = e;
		});
		await act(async () => {
			await Promise.resolve();
		});

		expect(a).toHaveBeenCalledTimes(1);
		expect(label('a')).toBe('9:00 AM');
		expect(thrown).toBeUndefined();
	});

	test('a picker whose action threw synchronously can still send the next pick', async () => {
		const native = nativeDialog();
		const a = jest
			.fn()
			.mockImplementationOnce(() => {
				throw new Error('boom');
			})
			.mockResolvedValue(true);
		renderWithActionSheet(<>{[picker('a', '09:00', a)]}</>);
		fireEvent.press(field('a'));
		await native.set(at(10, 0)).catch(() => undefined);
		fireEvent.press(field('a'));
		await native.set(at(11, 0));

		expect(a).toHaveBeenCalledTimes(2);
		expect(a).toHaveBeenLastCalledWith({ value: '11:00' });
		expect(label('a')).toBe('11:00 AM');
	});

	test('rejection then an older success settling late: shows the older accepted pick, not the rejected one', async () => {
		const native = nativeDialog();
		let resolveFirst!: (ok: boolean) => void;
		let rejectSecond!: (e: Error) => void;
		const a = jest
			.fn()
			.mockImplementationOnce(() => new Promise<boolean>(res => (resolveFirst = res)))
			.mockImplementationOnce(() => new Promise<boolean>((_res, rej) => (rejectSecond = rej)));
		renderWithActionSheet(<>{[picker('a', '09:00', a)]}</>);
		fireEvent.press(field('a'));
		await native.set(at(10, 0));
		fireEvent.press(field('a'));
		await native.set(at(11, 0));
		expect(label('a')).toBe('11:00 AM');

		await act(async () => rejectSecond(new Error('no')));
		expect(label('a')).toBe('9:00 AM');
		await act(async () => resolveFirst(true));
		expect(label('a')).toBe('10:00 AM');
	});

	test('a server value arriving between two pending picks wins over both failing', async () => {
		const native = nativeDialog();
		let rejectFirst!: (e: Error) => void;
		let resolveSecond!: (ok: boolean) => void;
		const a = jest
			.fn()
			.mockImplementationOnce(() => new Promise<boolean>((_r, rej) => (rejectFirst = rej)))
			.mockImplementationOnce(() => new Promise<boolean>(res => (resolveSecond = res)));
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a)]}</>);
		fireEvent.press(field('a'));
		await native.set(at(10, 0));
		view.rerender(<>{[picker('a', '12:00', a)]}</>);
		expect(label('a')).toBe('12:00 PM');
		fireEvent.press(field('a'));
		await native.set(at(13, 0));
		await act(async () => rejectFirst(new Error('x')));
		expect(label('a')).toBe('1:00 PM');
		await act(async () => resolveSecond(false));
		expect(label('a')).toBe('12:00 PM');
	});
});
