import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { MultiSelectContent } from './MultiSelectContent';
import { type IItemData } from '.';

jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({ hideActionSheet: jest.fn() })
}));

const item = (name: string): IItemData => ({ value: { name }, text: { text: name } });

const deferred = () => {
	let resolve: (value: IItemData[]) => void = () => {};
	const promise = new Promise<IItemData[]>(r => {
		resolve = r;
	});
	return { promise, resolve };
};

const renderContent = (onSearch: (keyword: string) => Promise<IItemData[] | undefined>) =>
	render(
		<MultiSelectContent
			onSearch={onSearch}
			options={[]}
			multiselect
			select={jest.fn()}
			onChange={jest.fn()}
			setCurrentValue={jest.fn()}
			onHide={jest.fn()}
			selectedItems={[]}
		/>
	);

const search = (text: string) => {
	fireEvent.changeText(screen.getByTestId('multi-select-search'), text);
	act(() => {
		jest.runOnlyPendingTimers();
	});
};

describe('MultiSelectContent search', () => {
	beforeEach(() => {
		jest.useFakeTimers();
	});

	afterEach(() => {
		jest.useRealTimers();
	});

	it('keeps the latest search results when an older search answers last', async () => {
		const answers: Record<string, ReturnType<typeof deferred>> = { a: deferred(), ab: deferred() };
		renderContent(keyword => answers[keyword].promise);

		search('a');
		search('ab');

		await act(async () => {
			answers.ab.resolve([item('ab-result')]);
		});
		await act(async () => {
			answers.a.resolve([item('a-result')]);
		});

		expect(screen.queryByTestId('multi-select-item-ab-result')).toBeTruthy();
		expect(screen.queryByTestId('multi-select-item-a-result')).toBeNull();
	});

	it('shows the latest search results when answers arrive in order', async () => {
		const answers: Record<string, ReturnType<typeof deferred>> = { a: deferred(), ab: deferred() };
		renderContent(keyword => answers[keyword].promise);

		search('a');
		search('ab');

		await act(async () => {
			answers.a.resolve([item('a-result')]);
		});
		await act(async () => {
			answers.ab.resolve([item('ab-result')]);
		});

		expect(screen.queryByTestId('multi-select-item-ab-result')).toBeTruthy();
		expect(screen.queryByTestId('multi-select-item-a-result')).toBeNull();
	});
});
