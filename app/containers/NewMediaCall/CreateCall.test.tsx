import { act, fireEvent, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import { CreateCall } from './CreateCall';
import { usePeerAutocompleteStore } from '~/lib/services/voip/usePeerAutocompleteStore';
import { mockedStore } from '~/reducers/mockedStore';
import type { TPeerItem } from '~/lib/services/voip/getPeerAutocompleteOptions';
import { initStore } from '~/lib/store/auxStore';
import { setUser } from '~/actions/login';

const mockStartCall = jest.fn();
const mockHideActionSheet = jest.fn();
const mockUseIsInActiveVoipCall = jest.fn(() => false);

jest.mock('~/lib/services/voip/MediaSessionInstance', () => {
	const instance = {};
	Object.defineProperty(instance, 'startCall', {
		value: (...args: unknown[]) => mockStartCall(...args),
		writable: false,
		configurable: false
	});
	return { mediaSessionInstance: instance };
});

jest.mock('~/lib/services/voip/isInActiveVoipCall', () => ({
	useIsInActiveVoipCall: () => mockUseIsInActiveVoipCall()
}));

jest.mock('../ActionSheet/Provider', () => ({
	...jest.requireActual('../ActionSheet/Provider'),
	hideActionSheetRef: () => mockHideActionSheet()
}));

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

const sipPeer: TPeerItem = {
	type: 'sip',
	value: '+5511999999999',
	label: '+55 11 99999-9999'
};

describe('CreateCall', () => {
	beforeAll(() => {
		initStore(mockedStore);
	});

	beforeEach(() => {
		jest.clearAllMocks();
		usePeerAutocompleteStore.setState({ selectedPeer: null });
		mockUseIsInActiveVoipCall.mockReturnValue(false);
		mockedStore.dispatch(setUser({ id: 'me-id', username: 'me' }));
	});

	it('should not call startCall or hideActionSheet when disabled and pressed', () => {
		setStoreState(null);
		const { getByTestId } = render(
			<Wrapper>
				<CreateCall />
			</Wrapper>
		);

		fireEvent.press(getByTestId('new-media-call-button'));
		expect(mockStartCall).not.toHaveBeenCalled();
		expect(mockHideActionSheet).not.toHaveBeenCalled();
	});

	it('should call startCall with user type when user peer is selected and pressed', async () => {
		setStoreState(userPeer);
		const { getByTestId } = render(
			<Wrapper>
				<CreateCall />
			</Wrapper>
		);

		fireEvent.press(getByTestId('new-media-call-button'));
		await act(() => Promise.resolve());
		expect(mockStartCall).toHaveBeenCalledTimes(1);
		expect(mockStartCall).toHaveBeenCalledWith('user-1', 'user');
		expect(mockHideActionSheet).toHaveBeenCalledTimes(1);
	});

	it('should not invoke startCall when an active VoIP call is present and button is pressed', () => {
		setStoreState(userPeer);
		mockUseIsInActiveVoipCall.mockReturnValue(true);
		const { getByTestId } = render(
			<Wrapper>
				<CreateCall />
			</Wrapper>
		);

		fireEvent.press(getByTestId('new-media-call-button'));
		expect(mockStartCall).not.toHaveBeenCalled();
		expect(mockHideActionSheet).not.toHaveBeenCalled();
	});

	it('should call startCall when SIP peer is selected and pressed', async () => {
		setStoreState(sipPeer);
		const { getByTestId } = render(
			<Wrapper>
				<CreateCall />
			</Wrapper>
		);

		fireEvent.press(getByTestId('new-media-call-button'));
		await act(() => Promise.resolve());
		expect(mockStartCall).toHaveBeenCalledTimes(1);
		expect(mockStartCall).toHaveBeenCalledWith('+5511999999999', 'sip');
		expect(mockHideActionSheet).toHaveBeenCalledTimes(1);
	});

	it('should not call startCall when selected user peer matches the logged-in user id', async () => {
		const selfPeer: TPeerItem = {
			type: 'user',
			value: 'me-id',
			label: 'Me',
			username: 'me'
		};
		setStoreState(selfPeer);
		const { getByTestId } = render(
			<Wrapper>
				<CreateCall />
			</Wrapper>
		);

		fireEvent.press(getByTestId('new-media-call-button'));
		await act(() => Promise.resolve());
		expect(mockStartCall).not.toHaveBeenCalled();
		expect(mockHideActionSheet).not.toHaveBeenCalled();
	});
});
