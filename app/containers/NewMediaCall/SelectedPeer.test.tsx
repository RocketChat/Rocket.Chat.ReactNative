import { fireEvent, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import { SelectedPeer } from './SelectedPeer';
import { usePeerAutocompleteStore } from '~/lib/services/voip/usePeerAutocompleteStore';
import { mockedStore } from '~/reducers/mockedStore';
import type { TPeerItem } from '~/lib/services/voip/getPeerAutocompleteOptions';

const setStoreState = (selectedPeer: TPeerItem | null) => {
	usePeerAutocompleteStore.setState({ selectedPeer });
};

const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={mockedStore}>{children}</Provider>;

const userPeer: TPeerItem = {
	type: 'user',
	value: 'user-1',
	label: 'Alice Johnson',
	username: 'alice.johnson'
};

describe('SelectedPeer', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		usePeerAutocompleteStore.setState({ selectedPeer: null });
	});

	it('should return null when no peer is selected', () => {
		setStoreState(null);
		const { queryByTestId } = render(
			<Wrapper>
				<SelectedPeer />
			</Wrapper>
		);

		expect(queryByTestId('new-media-call-clear-selected-peer')).toBeNull();
	});

	it('should clear selected peer when clear button is pressed', () => {
		usePeerAutocompleteStore.setState({ selectedPeer: userPeer });

		const { getByTestId } = render(
			<Wrapper>
				<SelectedPeer />
			</Wrapper>
		);

		fireEvent.press(getByTestId('new-media-call-clear-selected-peer'));
		expect(usePeerAutocompleteStore.getState().selectedPeer).toBeNull();
	});
});
