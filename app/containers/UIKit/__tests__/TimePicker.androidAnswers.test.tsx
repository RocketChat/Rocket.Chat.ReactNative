import { StrictMode } from 'react';
import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import { Provider } from 'react-redux';
import { DateTimePickerAndroid, type AndroidNativeProps } from '@react-native-community/datetimepicker';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { TimePicker } from '../TimePicker';
import { type IElement } from '../interfaces';
import { MessageBlock } from '../MessageBlock';
import { mockedStore } from '~/reducers/mockedStore';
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

// One dialog at a time; a second open only updates the shown dialog and is never answered.
// Answers, including the one dismiss() causes, are queued until deliver().
const nativeDialog = () => {
	let shown: { props: AndroidNativeProps; args: AndroidNativeProps } | null = null;
	const inFlight: (() => void)[] = [];
	AppState.currentState = 'active';
	const answer = (props: AndroidNativeProps, date?: Date) => {
		inFlight.push(() =>
			date ? props.onValueChange?.({ nativeEvent: { timestamp: date.getTime(), utcOffset: 0 } }, date) : props.onDismiss?.()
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
			answer(current.props);
		}
		return Promise.resolve(Boolean(current));
	});
	const user = (date?: Date) => {
		const current = shown;
		shown = null;
		if (current) {
			answer(current.props, date);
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
		userSet: (date: Date) => user(date),
		deliver,
		set: async (date: Date) => {
			user(date);
			await deliver();
		}
	};
};

const flush = () =>
	act(async () => {
		await Promise.resolve();
		await Promise.resolve();
	});

afterEach(() => {
	jest.restoreAllMocks();
});

describe('TimePicker: one Android dialog for several fields', () => {
	test('two fields tapped in the same frame: the answer goes only to the field the dialog shows', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);

		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		const value = native.shownValue();
		expect([value?.getUTCHours(), value?.getUTCMinutes()]).toEqual([18, 0]);
		await native.set(at(18, 30));

		expect(a).not.toHaveBeenCalled();
		expect(b).toHaveBeenCalledWith({ value: '18:30' });
	});

	test('a message update that only regenerates the blockId leaves the open dialog alone', () => {
		const native = nativeDialog();
		const blocks = (blockId: string) => [
			{ type: 'actions', appId: 'app', blockId, elements: [{ type: 'time_picker', actionId: 't' }] }
		];
		const ui = (blockId: string) => (
			<Provider store={mockedStore}>
				<MessageBlock blocks={blocks(blockId)} context={{ appId: 'app', rid: 'r', action: jest.fn(), state: jest.fn() }} />
			</Provider>
		);
		const view = renderWithActionSheet(ui('b1'));
		fireEvent.press(field('t'));

		view.rerender(ui('b2'));

		expect(native.dismiss).not.toHaveBeenCalled();
		expect(native.isShown()).toBe(true);
	});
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

describe('TimePicker: Android dialogs folded into one', () => {
	test('A opens, B opens (folded), B unmounts, then set: nothing is sent and the dialog is gone', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		view.rerender(<>{[picker('a', '09:00', a)]}</>);
		expect(native.dismiss).toHaveBeenCalledTimes(1);
		await native.set(at(10, 0));
		await native.deliver();
		expect(native.isShown()).toBe(false);
		expect(a).not.toHaveBeenCalled();
		expect(b).not.toHaveBeenCalled();
		expect(label('a')).toBe('9:00 AM');
	});

	test('A opens, B opens (folded), A unmounts, then set: B gets the answer once, the dialog stays', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		view.rerender(<>{[picker('b', '18:00', b)]}</>);
		expect(native.dismiss).not.toHaveBeenCalled();
		expect(native.isShown()).toBe(true);
		await native.set(at(19, 30));
		expect(a).not.toHaveBeenCalled();
		expect(b).toHaveBeenCalledTimes(1);
		expect(b).toHaveBeenCalledWith({ value: '19:30' });
		expect(label('b')).toBe('7:30 PM');
	});

	test('A opens, B opens (folded), B unmounts, A opens again before the dismissal reaches JS: A gets its set', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		view.rerender(<>{[picker('a', '09:00', a)]}</>);
		fireEvent.press(field('a'));
		await native.deliver();
		expect(native.isShown()).toBe(true);

		await native.set(at(7, 45));
		expect(b).not.toHaveBeenCalled();
		expect(a).toHaveBeenCalledTimes(1);
		expect(a).toHaveBeenCalledWith({ value: '07:45' });
	});

	test('folded A then B, user sets, A unmounts before the answer reaches JS: B gets it once', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		native.userSet(at(20, 0));
		view.rerender(<>{[picker('b', '18:00', b)]}</>);
		await native.deliver();
		expect(a).not.toHaveBeenCalled();
		expect(b).toHaveBeenCalledTimes(1);
		expect(b).toHaveBeenCalledWith({ value: '20:00' });
	});

	test('two sets queued from two dialogs of the same picker are each sent once', async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		renderWithActionSheet(<>{[picker('a', '09:00', a)]}</>);
		fireEvent.press(field('a'));
		native.userSet(at(10, 0));
		fireEvent.press(field('a'));
		native.userSet(at(11, 0));
		await native.deliver();
		await flush();
		expect(a).toHaveBeenCalledTimes(2);
		expect(a).toHaveBeenNthCalledWith(1, { value: '10:00' });
		expect(a).toHaveBeenNthCalledWith(2, { value: '11:00' });
		expect(label('a')).toBe('11:00 AM');
	});
});

describe('TimePicker: Android failing actions on folded dialogs', () => {
	test('accepted, then a throwing action: restores the accepted pick, not the initial value', async () => {
		const native = nativeDialog();
		const a = jest
			.fn()
			.mockResolvedValueOnce(true)
			.mockImplementationOnce(() => {
				throw new Error('boom');
			});
		renderWithActionSheet(<>{[picker('a', '09:00', a)]}</>);
		fireEvent.press(field('a'));
		await native.set(at(10, 0));
		await flush();
		expect(label('a')).toBe('10:00 AM');
		fireEvent.press(field('a'));
		await native.set(at(11, 0)).catch(() => undefined);
		await flush();
		expect(a).toHaveBeenCalledTimes(2);
		expect(label('a')).toBe('10:00 AM');
	});
});

describe('TimePicker: Android dialog of a picker removed in the background', () => {
	afterEach(() => {
		AppState.currentState = 'active';
	});

	const appStateListeners = () => {
		const listeners = new Set<(state: AppStateStatus) => void>();
		jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
			listeners.add(listener);
			return { remove: () => listeners.delete(listener) } as unknown as NativeEventSubscription;
		});
		return Object.assign((state: AppStateStatus) => act(() => [...listeners].forEach(listener => listener(state))), {
			live: () => listeners.size
		});
	};

	test('is closed once the app is active again, and only once', async () => {
		const native = nativeDialog();
		const emit = appStateListeners();
		const a = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a)]}</>);
		fireEvent.press(field('a'));
		AppState.currentState = 'background';

		view.rerender(<></>);
		expect(native.dismiss).not.toHaveBeenCalled();

		await emit('inactive');
		expect(native.dismiss).not.toHaveBeenCalled();
		await emit('active');
		expect(native.dismiss).toHaveBeenCalledTimes(1);
		await emit('background');
		await emit('active');
		expect(native.dismiss).toHaveBeenCalledTimes(1);
	});

	test('leaves a dialog another picker opened before the app became active', async () => {
		const native = nativeDialog();
		const emit = appStateListeners();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		AppState.currentState = 'background';
		view.rerender(<>{[picker('b', '18:00', b)]}</>);
		fireEvent.press(field('b'));

		await emit('active');

		expect(native.dismiss).not.toHaveBeenCalled();
		expect(native.isShown()).toBe(true);
	});

	test('two pickers removed with their dialogs open are closed with one dismiss', async () => {
		const native = nativeDialog();
		const emit = appStateListeners();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		AppState.currentState = 'background';
		view.rerender(<>{[picker('b', '18:00', b)]}</>);
		fireEvent.press(field('b'));
		view.rerender(<></>);

		await emit('active');

		expect(native.dismiss).toHaveBeenCalledTimes(1);
		expect(emit.live()).toBe(0);
	});

	test('keeps at most one AppState listener across repeated removals in the background', async () => {
		nativeDialog();
		const emit = appStateListeners();
		const view = renderWithActionSheet(<></>);
		AppState.currentState = 'background';
		['a', 'b', 'c', 'd'].forEach(id => {
			view.rerender(<>{[picker(id, '09:00', jest.fn().mockResolvedValue(true))]}</>);
			fireEvent.press(field(id));
			view.rerender(<></>);
		});

		expect(emit.live()).toBe(1);

		await emit('active');
		expect(emit.live()).toBe(0);
	});
});
