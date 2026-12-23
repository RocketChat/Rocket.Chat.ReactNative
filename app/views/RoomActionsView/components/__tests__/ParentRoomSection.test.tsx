import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode } from 'react';

import ParentRoomSection from '../ParentRoomSection';
import { mockedStore } from '~/reducers/mockedStore';
import { initStore } from '~/lib/store/auxStore';
import { getSubscriptionByRoomId } from '~/lib/database/services/Subscription';
import { getRoomInfo } from '~/lib/services/restApi';
import { goRoom } from '~/lib/methods/helpers/goRoom';

jest.mock('~/lib/database/services/Subscription', () => ({
	...jest.requireActual('~/lib/database/services/Subscription'),
	getSubscriptionByRoomId: jest.fn()
}));

jest.mock('~/lib/services/restApi', () => ({
	...jest.requireActual('~/lib/services/restApi'),
	getRoomInfo: jest.fn()
}));

jest.mock('~/lib/methods/helpers/goRoom', () => ({
	goRoom: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	...jest.requireActual('~/lib/methods/helpers/log'),
	default: jest.fn()
}));

const mockGetSubscriptionByRoomId = jest.mocked(getSubscriptionByRoomId);
const mockGetRoomInfo = jest.mocked(getRoomInfo);
const mockGoRoom = jest.mocked(goRoom);

const Wrapper = ({ children }: { children: ReactNode }) => <Provider store={mockedStore}>{children}</Provider>;

const renderSection = (prid?: string) =>
	render(
		<Wrapper>
			<ParentRoomSection prid={prid} />
		</Wrapper>
	);

describe('ParentRoomSection', () => {
	beforeAll(() => {
		initStore(mockedStore);
	});

	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('stays hidden in a room that is not a discussion', () => {
		const { toJSON } = renderSection(undefined);

		expect(toJSON()).toBeNull();
		expect(mockGetSubscriptionByRoomId).not.toHaveBeenCalled();
	});

	it('names the parent from the local subscription without asking the server', async () => {
		mockGetSubscriptionByRoomId.mockResolvedValue({ rid: 'parent-rid', t: 'c', name: 'alphabet' } as any);

		renderSection('parent-rid');

		expect(await screen.findByText('alphabet')).toBeTruthy();
		expect(mockGetSubscriptionByRoomId).toHaveBeenCalledWith('parent-rid');
		expect(mockGetRoomInfo).not.toHaveBeenCalled();
	});

	it('asks the server for the parent when the user is not subscribed to it', async () => {
		mockGetSubscriptionByRoomId.mockResolvedValue(null as any);
		mockGetRoomInfo.mockResolvedValue({ room: { _id: 'parent-rid', t: 'c', name: 'alphabet' }, success: true } as any);

		renderSection('parent-rid');

		expect(await screen.findByText('alphabet')).toBeTruthy();
		expect(mockGetRoomInfo).toHaveBeenCalledWith('parent-rid');
	});

	it('opens the parent room when the row is pressed', async () => {
		const parentRoom = { rid: 'parent-rid', t: 'p', name: 'alphabet' };
		mockGetSubscriptionByRoomId.mockResolvedValue(parentRoom as any);

		renderSection('parent-rid');
		fireEvent.press(await screen.findByTestId('room-actions-parent-room'));

		expect(mockGoRoom).toHaveBeenCalledWith({ item: parentRoom, isMasterDetail: false });
	});

	it('asks for the join code of a protected parent the user has not joined', async () => {
		mockGetSubscriptionByRoomId.mockResolvedValue(null as any);
		mockGetRoomInfo.mockResolvedValue({
			room: { _id: 'parent-rid', t: 'c', name: 'alphabet', joinCodeRequired: true },
			success: true
		} as any);

		renderSection('parent-rid');
		fireEvent.press(await screen.findByTestId('room-actions-parent-room'));

		expect(mockGoRoom).toHaveBeenCalledWith(
			expect.objectContaining({ item: expect.objectContaining({ rid: 'parent-rid', joinCodeRequired: true }) })
		);
	});

	it('stays hidden when the parent room cannot be loaded', async () => {
		mockGetSubscriptionByRoomId.mockResolvedValue(null as any);
		mockGetRoomInfo.mockRejectedValue(new Error('error-room-not-found'));

		const { toJSON } = renderSection('parent-rid');

		await waitFor(() => expect(mockGetRoomInfo).toHaveBeenCalledWith('parent-rid'));
		expect(toJSON()).toBeNull();
	});
});
