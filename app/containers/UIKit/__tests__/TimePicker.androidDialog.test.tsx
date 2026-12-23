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

const picker = (id: string, value: string, action: jest.Mock) => (
	<TimePicker key={id} element={el(id)} action={action} loading={false} value={value} error='' />
);

// Like the native module: one time dialog at a time. A second open updates the shown dialog and is
// never answered; the answer goes to the call that created the dialog.
const nativeDialog = () => {
	let shown: { props: AndroidNativeProps; args: AndroidNativeProps } | null = null;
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
		current?.props.onChange?.(
			{ type: 'dismissed', nativeEvent: { timestamp: current.props.value.getTime(), utcOffset: 0 } },
			current.props.value
		);
		return Promise.resolve(Boolean(current));
	});
	return {
		open,
		dismiss,
		isShown: () => shown !== null,
		shownValue: () => shown?.args.value,
		set: (date: Date) =>
			act(async () => {
				const current = shown;
				shown = null;
				current?.props.onChange?.({ type: 'set', nativeEvent: { timestamp: date.getTime(), utcOffset: 0 } }, date);
			})
	};
};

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

	test("removing a field whose open was folded into another field's dialog leaves a later dialog open", async () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));
		await native.set(at(10, 0));

		fireEvent.press(field('a'));
		view.rerender(<>{[picker('a', '09:00', a)]}</>);

		expect(native.dismiss).not.toHaveBeenCalled();
		expect(native.isShown()).toBe(true);
	});

	test('removing a field whose dialog never opened leaves the dialog another field opened', () => {
		const native = nativeDialog();
		native.open.mockImplementationOnce(() => undefined);
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));
		fireEvent.press(field('b'));

		view.rerender(<>{[picker('b', '18:00', b)]}</>);

		expect(native.dismiss).not.toHaveBeenCalled();
		expect(native.isShown()).toBe(true);
	});

	test('removing the field that owns the open dialog closes it', () => {
		const native = nativeDialog();
		const a = jest.fn().mockResolvedValue(true);
		const b = jest.fn().mockResolvedValue(true);
		const view = renderWithActionSheet(<>{[picker('a', '09:00', a), picker('b', '18:00', b)]}</>);
		fireEvent.press(field('a'));

		view.rerender(<>{[picker('b', '18:00', b)]}</>);

		expect(native.dismiss).toHaveBeenCalledTimes(1);
		expect(native.isShown()).toBe(false);
		expect(a).not.toHaveBeenCalled();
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
