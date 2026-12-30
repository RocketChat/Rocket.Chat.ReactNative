import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { BlockContext } from '@rocket.chat/ui-kit';

import { MultiSelect } from '../index';

jest.mock('~/theme', () => ({
	useTheme: () => ({ colors: { fontTitlesLabels: 'black', fontSecondaryInfo: 'gray' } })
}));

jest.mock('@rocket.chat/ui-kit', () => ({
	BlockContext: {
		FORM: 'FORM',
		ACTION: 'ACTION'
	}
}));

jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({
		showActionSheet: mockShowActionSheet,
		hideActionSheet: mockHideActionSheet
	})
}));

const mockShowActionSheet = jest.fn();
const mockHideActionSheet = jest.fn();

const options = [
	{ value: '1', text: { text: 'Option 1' } },
	{ value: '2', text: { text: 'Option 2' } }
];

describe('MultiSelect', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('renders with default placeholder', () => {
		const { getByText } = render(<MultiSelect options={options} onChange={jest.fn()} />);
		expect(getByText('Search')).toBeTruthy();
	});

	it('opens ActionSheet when pressed (single select)', () => {
		const { getByText } = render(<MultiSelect options={options} onChange={jest.fn()} />);
		fireEvent.press(getByText('Search'));
		expect(mockShowActionSheet).toHaveBeenCalled();
	});

	it('renders multiselect button with count', () => {
		const { getByText } = render(<MultiSelect options={options} onChange={jest.fn()} multiselect />);
		expect(getByText('0 selecteds')).toBeTruthy();
	});

	it('calls onChange with single value when selecting in single mode', () => {
		const onChange = jest.fn();
		const { getByText } = render(<MultiSelect options={options} onChange={onChange} />);

		// simulate user selection through exposed method
		fireEvent.press(getByText('Search'));
		const instance: any = mockShowActionSheet.mock.calls[0][0].children.props;
		instance.onChange({ value: '1' });

		expect(onChange).toHaveBeenCalledWith({ value: '1' });
	});

	it('calls onChange with array when selecting in multi mode', async () => {
		const onChange = jest.fn();
		const { getByText } = render(<MultiSelect options={options} onChange={onChange} multiselect />);

		fireEvent.press(getByText('0 selecteds'));
		const instance: any = mockShowActionSheet.mock.calls[0][0].children.props;

		// simulate selecting first item
		instance.onChange({ value: ['1'] });

		await waitFor(() => {
			expect(onChange).toHaveBeenCalledWith({ value: ['1'] });
		});
	});

	it('renders with Chips in FORM context', () => {
		const { getByText } = render(<MultiSelect context={BlockContext.FORM} options={options} onChange={jest.fn()} />);
		expect(getByText('Search')).toBeTruthy();
	});

	it('does not allow selection when disabled', () => {
		const onChange = jest.fn();
		const { getByText } = render(
			<MultiSelect context={BlockContext.FORM} options={options} onChange={onChange} disabled value={[options[0]]} />
		);

		expect(getByText('Option 1')).toBeTruthy();

		const instance: any = getByText('Option 1').parent?.props;
		instance.onSelect?.(options[0]);

		expect(onChange).not.toHaveBeenCalled();
	});

	describe('sheet lifecycle on unmount', () => {
		const openSheet = (utils: ReturnType<typeof render>, label = 'Search') => {
			fireEvent.press(utils.getByText(label));
			const call = mockShowActionSheet.mock.calls[mockShowActionSheet.mock.calls.length - 1][0];
			return { content: call.children.props as any, sheetOptions: call as any };
		};

		it('hides the action sheet when unmounted while the sheet is open', () => {
			const utils = render(<MultiSelect options={options} onChange={jest.fn()} />);
			openSheet(utils);
			utils.unmount();
			expect(mockHideActionSheet).toHaveBeenCalledTimes(1);
		});

		it('ignores sheet content onChange after unmount in multiselect mode', () => {
			const onChange = jest.fn();
			const utils = render(<MultiSelect options={options} onChange={onChange} multiselect />);
			const { content } = openSheet(utils, '0 selecteds');
			utils.unmount();
			content.onChange({ value: ['1'] });
			expect(onChange).not.toHaveBeenCalled();
		});

		it('does not hide the action sheet when unmounted without ever opening it', () => {
			const utils = render(<MultiSelect options={options} onChange={jest.fn()} />);
			utils.unmount();
			expect(mockHideActionSheet).not.toHaveBeenCalled();
		});

		it('does not hide the action sheet when unmounted after the user closed it', () => {
			const utils = render(<MultiSelect options={options} onChange={jest.fn()} />);
			const { sheetOptions } = openSheet(utils);
			sheetOptions.onClose();
			utils.unmount();
			expect(mockHideActionSheet).not.toHaveBeenCalled();
		});

		it('forwards sheet content onChange to the onChange prop while mounted', () => {
			const onChange = jest.fn();
			const utils = render(<MultiSelect options={options} onChange={onChange} multiselect />);
			const { content } = openSheet(utils, '0 selecteds');
			content.onChange({ value: ['1', '2'] });
			expect(onChange).toHaveBeenCalledTimes(1);
			expect(onChange).toHaveBeenCalledWith({ value: ['1', '2'] });
		});

		it('calls the onClose prop when the sheet options onClose runs', () => {
			const onClose = jest.fn();
			const utils = render(<MultiSelect options={options} onChange={jest.fn()} onClose={onClose} />);
			const { sheetOptions } = openSheet(utils);
			sheetOptions.onClose();
			expect(onClose).toHaveBeenCalledTimes(1);
		});

		it('hides the action sheet once when unmounted after a close and reopen', () => {
			const utils = render(<MultiSelect options={options} onChange={jest.fn()} />);
			const first = openSheet(utils);
			first.sheetOptions.onClose();
			openSheet(utils);
			utils.unmount();
			expect(mockHideActionSheet).toHaveBeenCalledTimes(1);
		});
	});
});
