import { fireEvent, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import { PeerList } from './PeerList';
import { usePeerAutocompleteStore } from '~/lib/services/voip/usePeerAutocompleteStore';
import { mockedStore } from '~/reducers/mockedStore';
import type { TPeerItem } from '~/lib/services/voip/getPeerAutocompleteOptions';

const setStoreState = (options: TPeerItem[], selectedPeer: TPeerItem | null = null) => {
	usePeerAutocompleteStore.setState({ options, selectedPeer });
};

const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={mockedStore}>{children}</Provider>;

const mockOptions: TPeerItem[] = [
	{
		type: 'sip',
		value: '+5511988887777',
		label: '+55 11 98888-7777'
	},
	{
		type: 'user',
		value: 'user-1',
		label: 'Alice Johnson',
		username: 'alice.johnson'
	},
	{
		type: 'user',
		value: 'user-2',
		label: 'Bob Smith',
		username: 'bob.smith'
	}
];

describe('PeerList', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		usePeerAutocompleteStore.setState({ options: [], selectedPeer: null });
	});

	it('should return null when peer is selected', () => {
		setStoreState(mockOptions, mockOptions[1]);
		const { queryByTestId } = render(
			<Wrapper>
				<PeerList />
			</Wrapper>
		);

		expect(queryByTestId('new-media-call-option-user-1')).toBeNull();
	});

	it('should set selected peer, clear filter and fetch options when option is pressed', () => {
		usePeerAutocompleteStore.setState({
			options: mockOptions,
			selectedPeer: null,
			filter: 'Alice'
		});

		const { getByTestId } = render(
			<Wrapper>
				<PeerList />
			</Wrapper>
		);

		fireEvent.press(getByTestId('new-media-call-option-user-1'));

		expect(usePeerAutocompleteStore.getState().selectedPeer).toEqual(
			expect.objectContaining({
				type: 'user',
				value: 'user-1',
				label: 'Alice Johnson',
				username: 'alice.johnson'
			})
		);
		expect(usePeerAutocompleteStore.getState().filter).toBe('');
		expect(usePeerAutocompleteStore.getState().options).toEqual([]);
	});
});
