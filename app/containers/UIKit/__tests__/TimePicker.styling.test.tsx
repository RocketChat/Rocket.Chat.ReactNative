import { ActivityIndicator, StyleSheet } from 'react-native';
import { Provider } from 'react-redux';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { themes } from '~/lib/constants/colors';
import { mockedStore } from '~/reducers/mockedStore';
import { MessageBlock, ModalBlockWithContext } from '../MessageBlock';
import { TimePicker } from '../TimePicker';
import { type IElement } from '../interfaces';
import { renderWithActionSheet } from './testHelpers';

jest.mock('~/containers/ActionSheet/Provider', () => jest.requireActual('./testHelpers').mockActionSheetProvider);

const colors = themes.light;
const element = (fields: Record<string, unknown> = {}) =>
	({ type: 'time_picker', actionId: 't', ...fields }) as unknown as IElement;

const textColor = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color;

const borderColor = (text: string) => {
	let node: ReturnType<typeof screen.getByText> | null = screen.getByText(text);
	while (node) {
		const color = StyleSheet.flatten(node.props.style)?.borderColor;
		if (color) {
			return color;
		}
		node = node.parent;
	}
	return undefined;
};

const renderPicker = (props: { value?: string; error?: string; fields?: Record<string, unknown> } = {}) =>
	renderWithActionSheet(
		<TimePicker
			element={element({ placeholder: { type: 'plain_text', text: 'Pick a time' }, ...props.fields })}
			value={props.value ?? ''}
			action={jest.fn().mockResolvedValue(true)}
			loading={false}
			error={props.error ?? ''}
		/>
	);

describe('UIKit TimePicker field colours', () => {
	test('the placeholder uses the annotation colour and a shown time the label colour', () => {
		renderPicker();
		expect(textColor('Pick a time')).toBe(colors.fontAnnotation);

		screen.unmount();
		renderPicker({ value: '09:30' });
		expect(textColor('9:30 AM')).toBe(colors.fontTitlesLabels);
	});

	test('an error turns the border danger, and no error keeps the default stroke', () => {
		renderPicker({ value: '09:30', error: 'Required' });
		expect(borderColor('9:30 AM')).toBe(colors.buttonBackgroundDangerDefault);

		screen.unmount();
		renderPicker({ value: '09:30' });
		expect(borderColor('9:30 AM')).toBe(colors.strokeMedium);
	});
});

describe('UIKit time_picker block passes loading and error from the block context', () => {
	test('a pending block action shows the loading indicator', async () => {
		const action = jest.fn(() => new Promise<boolean>(() => undefined));
		const blocks = [{ type: 'actions', appId: 'app', blockId: 'when', elements: [{ type: 'time_picker', actionId: 't' }] }];
		renderWithActionSheet(
			<Provider store={mockedStore}>
				<MessageBlock blocks={blocks} context={{ appId: 'app', rid: 'room-1', action }} />
			</Provider>
		);
		expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull();

		fireEvent.press(screen.getByTestId('uikit-time-picker-t'));
		await act(async () => {
			fireEvent(screen.getByTestId('uikit-time-picker-t-native'), 'onValueChange', {}, new Date(Date.UTC(2024, 2, 10, 14, 5)));
		});
		await act(async () => {
			fireEvent.press(screen.getByTestId('uikit-time-picker-t-confirm'));
		});

		expect(action).toHaveBeenCalledTimes(1);
		expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy();
	});

	test('a modal error for the element shows on the field', () => {
		const blocks = [
			{
				type: 'input',
				appId: 'app',
				blockId: 'when',
				label: { type: 'plain_text', text: 'Meeting time' },
				element: { type: 'time_picker', actionId: 't', initialTime: '09:30' }
			}
		];
		renderWithActionSheet(
			<Provider store={mockedStore}>
				<ModalBlockWithContext blocks={blocks} state={jest.fn()} values={{}} errors={{ t: 'Required' }} />
			</Provider>
		);

		expect(textColor('9:30 AM')).toBe(colors.fontDanger);
		expect(borderColor('9:30 AM')).toBe(colors.buttonBackgroundDangerDefault);
	});
});
