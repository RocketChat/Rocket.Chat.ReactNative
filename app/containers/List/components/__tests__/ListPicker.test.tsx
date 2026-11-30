import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import ListPicker from '../ListPicker';
import { NativeListContext } from '~/containers/List/native/context';

const OPTIONS = [
	{ label: 'Light', value: 'light', testID: 'theme-light' },
	{ label: 'Dark', value: 'dark', testID: 'theme-dark' },
	{ label: 'System', value: 'system' }
];

const renderPicker = (onSelectionChange = jest.fn()) => (
	<ListPicker title='Theme' testID='theme-picker' options={OPTIONS} selection='dark' onSelectionChange={onSelectionChange}>
		<Text>row</Text>
	</ListPicker>
);

const renderInNativeList = (onSelectionChange = jest.fn()) =>
	render(<NativeListContext.Provider value={{ sectionIndex: 0 }}>{renderPicker(onSelectionChange)}</NativeListContext.Provider>);

const pressAction = (id: string) => fireEvent(screen.getByTestId('theme-picker'), 'pressAction', { nativeEvent: { event: id } });

describe('ListPicker', () => {
	it('renders a menu row with the title and selected value inside a native list', async () => {
		await renderInNativeList();
		const row = screen.getByTestId('theme-picker');
		expect(row.props.accessibilityRole).toBe('button');
		expect(row.props.accessibilityLabel).toBe('Theme');
		expect(row.props.accessibilityValue).toEqual({ text: 'Dark' });
		expect(screen.getByText('Theme')).toBeTruthy();
		expect(screen.getByText('Dark')).toBeTruthy();
		expect(screen.queryByText('row')).toBeNull();
	});

	it('marks only the selected option as on, keyed by its testID or value', async () => {
		await renderInNativeList();
		const { actions } = screen.getByTestId('theme-picker').props;
		expect(actions.map(({ id, state }: { id: string; state: string }) => [id, state])).toEqual([
			['theme-light', 'off'],
			['theme-dark', 'on'],
			['system', 'off']
		]);
	});

	it('sends the chosen option value, including the one already selected', async () => {
		const onSelectionChange = jest.fn();
		await renderInNativeList(onSelectionChange);
		pressAction('theme-light');
		pressAction('system');
		pressAction('theme-dark');
		expect(onSelectionChange.mock.calls).toEqual([['light'], ['system'], ['dark']]);
	});

	it('ignores an action that matches no option', async () => {
		const onSelectionChange = jest.fn();
		await renderInNativeList(onSelectionChange);
		pressAction('unknown');
		expect(onSelectionChange).not.toHaveBeenCalled();
	});

	it('renders its child outside a native list', async () => {
		await render(renderPicker());
		expect(screen.getByText('row')).toBeTruthy();
		expect(screen.queryByTestId('theme-picker')).toBeNull();
	});
});
