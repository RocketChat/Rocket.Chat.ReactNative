import { Provider } from 'react-redux';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import { TimePicker } from '../TimePicker';
import { type IElement } from '../interfaces';
import { MessageBlock } from '../MessageBlock';
import { mockedStore } from '~/reducers/mockedStore';
import { renderWithActionSheet } from './testHelpers';

jest.mock('~/containers/ActionSheet/Provider', () => jest.requireActual('./testHelpers').mockActionSheetProvider);

const at = (hour: number, minute: number) => new Date(2024, 2, 10, hour, minute, 0, 0);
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
		language: 'en',
		action: jest.fn().mockResolvedValue(true),
		context: BlockContext.FORM,
		loading: false,
		value: '',
		error: '',
		...props
	};
	const view = renderWithActionSheet(<TimePicker {...(base as any)} />);
	return { action: base.action as jest.Mock, ...view };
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

	test('a newer failure restores the accepted time without waiting for an older pick', async () => {
		const first = deferred();
		const second = deferred();
		const action = jest.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
		renderPicker({ value: '09:30', action });

		await pick(at(10, 0));
		await pick(at(11, 0));
		await act(async () => second.resolve(false));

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
		const props = { language: 'en', context: BlockContext.FORM, loading: false, value: '', error: '' };
		const whenAction = jest.fn().mockResolvedValue(true);
		const otherAction = jest.fn().mockResolvedValue(true);
		const { rerender } = renderWithActionSheet(
			<>
				<TimePicker key='when' {...(props as any)} element={element} action={whenAction} />
				<TimePicker key='other' {...(props as any)} element={other} action={otherAction} />
			</>
		);
		openSheet();
		fireEvent.press(screen.getByTestId('uikit-time-picker-other'));

		rerender(
			<>
				<TimePicker key='other' {...(props as any)} element={other} action={otherAction} />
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
		const props = { element, language: 'en', context: BlockContext.FORM, loading: false, value: '', error: '' };
		const opened = jest.fn().mockResolvedValue(true);
		const latest = jest.fn().mockResolvedValue(true);
		const { rerender } = renderWithActionSheet(<TimePicker {...(props as any)} action={opened} />);
		openSheet();

		rerender(<TimePicker {...(props as any)} action={latest} />);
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
		const { rerender } = renderPicker({ value: '09:30', action, context: BlockContext.SECTION });

		await pick(at(10, 0));
		rerender(
			<TimePicker
				{...({ element, language: 'en', action, context: BlockContext.SECTION, loading: false, error: '' } as any)}
				value='11:30'
			/>
		);
		await act(async () => first.resolve(true));

		expect(label()).toBe('11:30 AM');
	});
});

describe('TimePicker: accessible name', () => {
	test('a field with no time and no placeholder is labelled "Choose a time"', () => {
		renderPicker();

		expect(label()).toBe('Choose a time');
	});

	test('the shown time is the label', () => {
		renderPicker({ value: '14:05' });

		expect(label()).toBe('2:05 PM');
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
