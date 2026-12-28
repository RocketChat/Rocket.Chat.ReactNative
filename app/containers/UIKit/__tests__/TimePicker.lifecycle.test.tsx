import { useState } from 'react';
import { Provider } from 'react-redux';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { TimePicker } from '../TimePicker';
import { type IElement } from '../interfaces';
import { MessageBlock } from '../MessageBlock';
import { mockedStore } from '~/reducers/mockedStore';
import { renderWithActionSheet } from './testHelpers';

jest.mock('~/containers/ActionSheet/Provider', () => jest.requireActual('./testHelpers').mockActionSheetProvider);

const at = (hour: number, minute: number) => new Date(Date.UTC(2024, 2, 10, hour, minute));
const element = { type: 'time_picker', actionId: 'when' } as unknown as IElement;
const label = () => screen.getByTestId('uikit-time-picker-when').props.accessibilityLabel;

const deferred = () => {
	let resolve!: (ok: boolean) => void;
	const promise = new Promise<boolean>(res => {
		resolve = res;
	});
	return { promise, resolve };
};

type TAction = jest.Mock<Promise<boolean>>;

const picker = ({ value = '', action, target = element }: { value?: string; action: TAction; target?: IElement }) => (
	<TimePicker element={target} action={action} loading={false} value={value} error='' />
);

const renderPicker = ({ value = '', action = jest.fn().mockResolvedValue(true) }: { value?: string; action?: TAction } = {}) => {
	const view = renderWithActionSheet(picker({ value, action }));
	return { action, ...view };
};

const openSheet = () => fireEvent.press(screen.getByTestId('uikit-time-picker-when'));

const pick = async (date: Date) => {
	openSheet();
	await act(async () => {
		fireEvent(
			screen.getByTestId('uikit-time-picker-when-native'),
			'onChange',
			{ type: 'set', nativeEvent: { timestamp: date.getTime(), utcOffset: 0 } },
			date
		);
	});
	await act(async () => {
		fireEvent.press(screen.getByTestId('uikit-time-picker-when-confirm'));
	});
};

describe('TimePicker: picks settling out of order', () => {
	test('an older success settling after a newer success keeps the newer pick', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		renderPicker({ value: '09:30', action });

		await pick(at(10, 0));
		await pick(at(11, 0));
		await act(async () => second.resolve(true));
		await act(async () => first.resolve(true));

		expect(label()).toBe('11:00 AM');
	});

	test('a newer failure shows an older pick still being sent, then the accepted time when that fails too', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		renderPicker({ value: '09:30', action });

		await pick(at(10, 0));
		await pick(at(11, 0));
		await act(async () => second.resolve(false));
		expect(label()).toBe('10:00 AM');

		await act(async () => first.resolve(false));
		expect(label()).toBe('9:30 AM');
	});

	test('an older success settling after a newer failure shows the older pick', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		renderPicker({ value: '09:30', action });

		await pick(at(10, 0));
		await pick(at(11, 0));
		await act(async () => second.resolve(false));
		await act(async () => first.resolve(true));

		expect(label()).toBe('10:00 AM');
	});

	test('an action that rejects restores the accepted time', async () => {
		const action = jest.fn().mockRejectedValueOnce(new Error('network'));
		renderPicker({ value: '09:30', action });

		await pick(at(10, 0));

		expect(label()).toBe('9:30 AM');
	});
});

describe('TimePicker: picks whose value the parent stores', () => {
	const renderEchoing = (answers: Promise<boolean>[]) => {
		const Host = () => {
			const [value, setValue] = useState('09:30');
			const action = async ({ value: next }: { value: unknown }) => {
				if (!(await answers.shift())) {
					throw new Error('rejected');
				}
				setValue(next as string);
				return undefined as unknown as boolean;
			};
			return <TimePicker element={element} value={value} action={action} loading={false} error='' />;
		};
		renderWithActionSheet(<Host />);
	};
	const settle = (answer: { resolve: (ok: boolean) => void }, ok: boolean) =>
		act(async () => {
			answer.resolve(ok);
			for (let i = 0; i < 20; i += 1) {
				await Promise.resolve();
			}
		});

	test('an older pick stored while a newer one is pending keeps showing the newer pick', async () => {
		const older = deferred();
		const newer = deferred();
		renderEchoing([older.promise, newer.promise]);

		await pick(at(10, 0));
		await pick(at(11, 0));
		await settle(older, true);
		expect(label()).toBe('11:00 AM');

		await settle(newer, true);
		expect(label()).toBe('11:00 AM');
	});

	test('a failed pick does not drop the older and newer picks still being sent', async () => {
		const first = deferred();
		const middle = deferred();
		const newest = deferred();
		renderEchoing([first.promise, middle.promise, newest.promise]);

		await pick(at(10, 0));
		await pick(at(11, 0));
		await pick(at(12, 0));
		await settle(middle, false);
		await settle(first, true);

		expect(label()).toBe('12:00 PM');
	});
});

describe('TimePicker: sheet ownership', () => {
	test('confirming a sheet whose picker was removed sends nothing', async () => {
		const { action, rerender } = renderPicker({ value: '09:30' });
		openSheet();
		const confirm = screen.getByTestId('uikit-time-picker-when-confirm');

		rerender(<></>);
		await act(async () => {
			fireEvent.press(confirm);
		});

		expect(action).not.toHaveBeenCalled();
	});

	test('removing a picker leaves a sheet another picker opened later working', async () => {
		const other = { type: 'time_picker', actionId: 'other' } as unknown as IElement;
		const whenAction = jest.fn().mockResolvedValue(true);
		const otherAction = jest.fn().mockResolvedValue(true);
		const { rerender } = renderWithActionSheet(
			<>
				<TimePicker key='when' element={element} action={whenAction} loading={false} value='' error='' />
				<TimePicker key='other' element={other} action={otherAction} loading={false} value='' error='' />
			</>
		);
		openSheet();
		fireEvent.press(screen.getByTestId('uikit-time-picker-other'));

		rerender(
			<>
				<TimePicker key='other' element={other} action={otherAction} loading={false} value='' error='' />
			</>
		);
		await act(async () => {
			fireEvent.press(screen.getByTestId('uikit-time-picker-other-confirm'));
		});

		expect(otherAction).toHaveBeenCalledTimes(1);
		expect(whenAction).not.toHaveBeenCalled();
	});
});

describe('TimePicker: sheet target', () => {
	test('confirming a sheet sends the pick through the action of the latest render', async () => {
		const opened = jest.fn().mockResolvedValue(true);
		const latest = jest.fn().mockResolvedValue(true);
		const { rerender } = renderWithActionSheet(picker({ action: opened }));
		openSheet();

		rerender(picker({ action: latest }));
		await act(async () => {
			fireEvent.press(screen.getByTestId('uikit-time-picker-when-confirm'));
		});

		expect(latest).toHaveBeenCalledTimes(1);
		expect(opened).not.toHaveBeenCalled();
	});
});

describe('TimePicker: server value during a pending pick', () => {
	test('an older pick succeeding after a newer server value keeps the server value', async () => {
		const first = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise);
		const { rerender } = renderPicker({ value: '09:30', action });

		await pick(at(10, 0));
		rerender(picker({ value: '11:30', action }));
		expect(label()).toBe('11:30 AM');
		await act(async () => first.resolve(true));

		expect(label()).toBe('11:30 AM');
	});

	test('a server value matching no pick replaces both pending picks, and a later success does not overwrite it', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		const { rerender } = renderPicker({ value: '09:00', action });

		await pick(at(10, 0));
		await pick(at(11, 0));
		rerender(picker({ value: '12:00', action }));
		expect(label()).toBe('12:00 PM');

		await act(async () => second.resolve(true));
		expect(label()).toBe('12:00 PM');
	});

	test('the value of an older pick arriving first does not stop the newer pick from being accepted', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		const { rerender } = renderPicker({ value: '09:00', action });

		await pick(at(10, 0));
		await pick(at(11, 0));
		rerender(picker({ value: '10:00', action }));
		await act(async () => first.resolve(true));
		await act(async () => second.resolve(true));

		expect(label()).toBe('11:00 AM');
	});

	test('a server value equal to an older failed pick replaces the newer pending pick', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		const { rerender } = renderPicker({ value: '09:00', action });

		await pick(at(10, 0));
		await pick(at(11, 0));
		await act(async () => first.resolve(false));
		rerender(picker({ value: '10:00', action }));

		expect(label()).toBe('10:00 AM');
	});
});

describe('time_picker in an actions block', () => {
	test('adding a time_picker next to a button on a message update renders without a hook-order error', () => {
		const blocks = (elements: object[]) => [{ type: 'actions', appId: 'app', blockId: 'acts', elements }];
		const button = { type: 'button', actionId: 'b', text: { type: 'plain_text', text: 'Go' } };
		const ui = (elements: object[]) => (
			<Provider store={mockedStore}>
				<MessageBlock blocks={blocks(elements)} context={{ appId: 'app', rid: 'r', action: jest.fn(), state: jest.fn() }} />
			</Provider>
		);
		const { rerender } = renderWithActionSheet(ui([button]));

		expect(() => rerender(ui([button, { type: 'time_picker', actionId: 't' }]))).not.toThrow();
		expect(screen.getByTestId('uikit-time-picker-t')).toBeOnTheScreen();
	});
});

describe('time_picker replaced in place by a message update', () => {
	const section = (actionId: string, blockId = 'when') => [
		{
			type: 'section',
			appId: 'app',
			blockId,
			text: { type: 'plain_text', text: 'When' },
			accessory: { type: 'time_picker', actionId }
		}
	];
	const ui = (actionId: string, action: jest.Mock, blockId?: string) => (
		<Provider store={mockedStore}>
			<MessageBlock blocks={section(actionId, blockId)} context={{ appId: 'app', rid: 'r', action, state: jest.fn() }} />
		</Provider>
	);
	const confirm = (actionId: string) =>
		act(async () => {
			fireEvent.press(screen.getByTestId(`uikit-time-picker-${actionId}-confirm`));
		});

	test("the new field starts empty instead of showing the old field's time", async () => {
		const action = jest.fn().mockResolvedValue(undefined);
		const { rerender } = renderWithActionSheet(ui('start', action));
		fireEvent.press(screen.getByTestId('uikit-time-picker-start'));
		await act(async () => {
			fireEvent(screen.getByTestId('uikit-time-picker-start-native'), 'onValueChange', {}, at(10, 0));
		});
		await confirm('start');
		expect(screen.getByTestId('uikit-time-picker-start').props.accessibilityLabel).toBe('10:00 AM');

		rerender(ui('end', action));

		expect(screen.getByTestId('uikit-time-picker-end').props.accessibilityLabel).toBe('Choose a time');
	});

	test("confirming the old field's open sheet sends nothing for the new field", async () => {
		const action = jest.fn().mockResolvedValue(undefined);
		const { rerender } = renderWithActionSheet(ui('start', action));
		fireEvent.press(screen.getByTestId('uikit-time-picker-start'));

		rerender(ui('end', action));
		await confirm('start');

		expect(action).not.toHaveBeenCalled();
		expect(screen.getByTestId('uikit-time-picker-end').props.accessibilityLabel).toBe('Choose a time');
	});

	test('a message update that only regenerates the blockId keeps the accepted pick', async () => {
		const action = jest.fn().mockResolvedValue(undefined);
		const { rerender } = renderWithActionSheet(ui('start', action, 'b1'));
		fireEvent.press(screen.getByTestId('uikit-time-picker-start'));
		await act(async () => {
			fireEvent(screen.getByTestId('uikit-time-picker-start-native'), 'onValueChange', {}, at(14, 5));
		});
		await confirm('start');

		rerender(ui('start', action, 'b2'));

		expect(screen.getByTestId('uikit-time-picker-start').props.accessibilityLabel).toBe('2:05 PM');
	});
});

describe('TimePicker: the same time picked or stored more than once', () => {
	const times = { A: at(10, 0), B: at(11, 0) };
	const values = { A: '10:00', B: '11:00' };
	type TTime = keyof typeof times;

	const play = async (steps: string[]) => {
		const answers: ReturnType<typeof deferred>[] = [];
		const action: TAction = jest.fn(() => {
			const answer = deferred();
			answers.push(answer);
			return answer.promise;
		});
		const { rerender } = renderPicker({ value: '09:30', action });
		for (const step of steps) {
			const [kind, arg, outcome] = step.split(' ');
			if (kind === 'pick') {
				await pick(times[arg as TTime]);
			} else if (kind === 'settle') {
				await act(async () => answers[Number(arg) - 1].resolve(outcome === 'ok'));
			} else {
				rerender(picker({ value: values[arg as TTime], action }));
			}
		}
	};

	test.each([
		[
			'a failed newest pick falls back to the newest pick still being sent',
			['pick A', 'pick B', 'pick A', 'settle 3 fails'],
			'11:00 AM'
		],
		[
			'a failed pick does not fall back to a pick older than the accepted one',
			['pick A', 'pick B', 'pick A', 'settle 2 ok', 'settle 3 fails'],
			'11:00 AM'
		],
		[
			'a server value equal to picks already accepted replaces a newer pending pick',
			['pick A', 'pick A', 'settle 1 ok', 'settle 2 ok', 'pick B', 'value A'],
			'10:00 AM'
		],
		[
			'a server value equal to an older pick still being sent keeps the newer pending pick',
			['pick A', 'pick A', 'settle 2 ok', 'pick B', 'settle 1 ok', 'value A'],
			'11:00 AM'
		],
		[
			'picks dropped by a server value matching none of them are not taken as its echo later',
			['pick A', 'pick A', 'settle 1 ok', 'value A', 'value B', 'pick B', 'settle 2 ok', 'value A'],
			'10:00 AM'
		],
		[
			'an echoed pick drops older picks, so a later server value is not taken as their echo',
			['pick A', 'pick B', 'pick A', 'settle 1 ok', 'settle 2 ok', 'value B', 'value A', 'value B'],
			'11:00 AM'
		],
		[
			'failures after echoes of older picks show the latest server value',
			['pick A', 'pick B', 'pick A', 'value A', 'value B', 'settle 1 ok', 'settle 2 fails', 'settle 3 fails'],
			'11:00 AM'
		],
		[
			'an echo of an older pick does not lower the accepted pick',
			['pick A', 'pick B', 'pick A', 'pick A', 'settle 1 ok', 'settle 3 ok', 'value A', 'settle 2 ok', 'settle 4 fails'],
			'10:00 AM'
		],
		[
			'a server value echoes the oldest matching pick',
			['pick A', 'pick B', 'pick A', 'pick A', 'settle 1 ok', 'settle 2 ok', 'settle 3 ok', 'value A', 'value B'],
			'10:00 AM'
		]
	])('%s', async (_name, steps, expected) => {
		await play(steps);

		expect(label()).toBe(expected);
	});
});
