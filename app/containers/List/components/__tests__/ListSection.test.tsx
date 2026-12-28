import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import ListSection from '../ListSection';
import ListSeparator from '../ListSeparator';
import { NativeListContext } from '~/containers/List/native/context';
import { ThemeContext } from '~/theme';
import { colors } from '~/lib/constants/colors';

jest.mock('../ListSeparator', () => {
	const { Text: MockText } = jest.requireActual('react-native');
	return () => <MockText>separator</MockText>;
});

jest.mock('~/containers/List/native/components/Section', () => {
	const { Text: MockText } = jest.requireActual('react-native');
	return ({ title }: { title?: string }) => <MockText>{`native section ${title}`}</MockText>;
});

describe('ListSection', () => {
	it('renders as a native section inside a native list', async () => {
		await render(
			<NativeListContext.Provider value={{ sectionIndex: 0 }}>
				<ListSection title='Calls' translateTitle={false}>
					<Text>row</Text>
				</ListSection>
			</NativeListContext.Provider>
		);
		expect(screen.getByText('native section Calls')).toBeTruthy();
		expect(screen.queryByText('row')).toBeNull();
	});

	it('renders its children outside a native list', async () => {
		await render(
			<ListSection>
				<Text>row</Text>
			</ListSection>
		);
		expect(screen.getByText('row')).toBeTruthy();
	});

	it('shows the header trailing element outside a native list', async () => {
		await render(
			<ListSection title='Status' translateTitle={false} headerTrailing={<Text>dot</Text>}>
				<Text>row</Text>
			</ListSection>
		);
		expect(screen.getByText('Status')).toBeTruthy();
		expect(screen.getByText('dot')).toBeTruthy();
	});

	it('keeps the separators around the rows when rows stand out from the background', async () => {
		await render(
			<ListSection>
				<ListSeparator />
				<Text>row</Text>
				<ListSeparator />
			</ListSection>
		);
		expect(screen.getAllByText('separator')).toHaveLength(2);
	});

	it('drops the trailing separator when rows blend into the background', async () => {
		const rowsOnBackground = { ...colors.black, surfaceListItem: colors.black.surfaceTint };
		await render(
			<ThemeContext.Provider value={{ theme: 'black', colors: rowsOnBackground }}>
				<ListSection>
					<ListSeparator />
					<Text>row</Text>
					<ListSeparator />
				</ListSection>
			</ThemeContext.Provider>
		);
		expect(screen.getAllByText('separator')).toHaveLength(1);
		expect(screen.getByText('row')).toBeTruthy();
	});
});
