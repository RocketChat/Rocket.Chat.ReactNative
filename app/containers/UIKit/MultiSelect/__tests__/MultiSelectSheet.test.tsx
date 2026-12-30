import { StrictMode } from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';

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

let mockPresented: { children: any; onClose?: () => void } | null = null;
const mockHideSpy = jest.fn();

const mockShow = jest.fn((options: any) => {
	mockPresented = options;
});

const mockHide = () => {
	mockHideSpy();
	const presented = mockPresented;
	mockPresented = null;
	presented?.onClose?.();
};

jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({
		showActionSheet: mockShow,
		hideActionSheet: mockHide
	})
}));

const options = [
	{ value: '1', text: { text: 'Option 1' } },
	{ value: '2', text: { text: 'Option 2' } }
];

const sheetProps = () => mockShow.mock.calls[mockShow.mock.calls.length - 1][0].children.props;

describe('MultiSelect sheet on unmount', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockPresented = null;
	});

	it('forwards selections to onChange under StrictMode while mounted', () => {
		const onChange = jest.fn();
		const { getByText } = render(
			<StrictMode>
				<MultiSelect options={options} onChange={onChange} multiselect />
			</StrictMode>
		);
		fireEvent.press(getByText('0 selecteds'));
		act(() => sheetProps().onChange({ value: ['1'] }));
		expect(onChange).toHaveBeenCalledWith({ value: ['1'] });
	});

	it('drops selections after unmount under StrictMode', () => {
		const onChange = jest.fn();
		const { getByText, unmount } = render(
			<StrictMode>
				<MultiSelect options={options} onChange={onChange} multiselect />
			</StrictMode>
		);
		fireEvent.press(getByText('0 selecteds'));
		const props = sheetProps();
		unmount();
		props.onChange({ value: ['1'] });
		expect(onChange).not.toHaveBeenCalled();
	});

	it('does not hide the sheet when a sibling MultiSelect unmounts while the other is open', () => {
		const Two = ({ showSecond }: { showSecond: boolean }) => (
			<>
				<MultiSelect options={options} onChange={jest.fn()} testID='a' />
				{showSecond ? <MultiSelect options={options} onChange={jest.fn()} testID='b' multiselect /> : null}
			</>
		);
		const { getByText, rerender } = render(<Two showSecond />);
		fireEvent.press(getByText('Search'));
		rerender(<Two showSecond={false} />);
		expect(mockHideSpy).not.toHaveBeenCalled();
	});

	it('hides the sheet when the opener unmounts while a sibling stays mounted', () => {
		const Two = ({ showFirst }: { showFirst: boolean }) => (
			<>
				{showFirst ? <MultiSelect options={options} onChange={jest.fn()} /> : null}
				<MultiSelect options={options} onChange={jest.fn()} multiselect />
			</>
		);
		const { getByText, rerender } = render(<Two showFirst />);
		fireEvent.press(getByText('Search'));
		rerender(<Two showFirst={false} />);
		expect(mockHideSpy).toHaveBeenCalledTimes(1);
	});

	it('does not hide again on unmount after single-select closed the sheet on pick', () => {
		const { getByText, unmount } = render(<MultiSelect options={options} onChange={jest.fn()} />);
		fireEvent.press(getByText('Search'));
		act(() => sheetProps().onHide());
		expect(mockHideSpy).toHaveBeenCalledTimes(1);
		unmount();
		expect(mockHideSpy).toHaveBeenCalledTimes(1);
	});

	it('hides the reopened sheet on unmount when the previous sheet reports closed after the reopen', () => {
		const { getByText, unmount } = render(<MultiSelect options={options} onChange={jest.fn()} />);
		fireEvent.press(getByText('Search'));
		const firstSheet = mockShow.mock.calls[0][0];
		fireEvent.press(getByText('Search'));
		act(() => firstSheet.onClose());
		unmount();
		expect(mockHideSpy).toHaveBeenCalledTimes(1);
	});
});
