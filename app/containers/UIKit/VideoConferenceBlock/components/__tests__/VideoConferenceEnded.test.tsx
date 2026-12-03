import { Provider } from 'react-redux';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { setUser } from '~/actions/login';
import { type VideoConferenceStatus, type VideoConferenceType } from '~/definitions/IVideoConference';
import { mockedStore } from '~/reducers/mockedStore';
import { usePexipCallStore } from '~/lib/services/videoConf/usePexipCallStore';
import { useCallStore } from '~/lib/services/voip/useCallStore';
import { type TCallUsers } from '../CallParticipants';
import VideoConferenceEnded from '../VideoConferenceEnded';

const mockShowInitCallActionSheet = jest.fn();
jest.mock('~/lib/hooks/useVideoConf', () => ({
	useVideoConf: () => ({ showInitCallActionSheet: mockShowInitCallActionSheet })
}));
jest.mock('~/containers/Avatar', () => {
	const { Text } = require('react-native');
	return ({ text }: { text: string }) => <Text>{`avatar:${text}`}</Text>;
});

const NOT_ANSWERED = 'Call was not answered';
const me = { _id: 'me', username: 'me', name: 'Me' };
const other = { _id: 'other', username: 'other', name: 'Other' };
const participant = { ...other, avatarETag: '' };

const renderEnded = ({
	type = 'videoconference',
	status = 3,
	createdBy = me,
	users = []
}: {
	type?: VideoConferenceType;
	status?: VideoConferenceStatus;
	createdBy?: typeof me;
	users?: TCallUsers;
}) =>
	render(
		<Provider store={mockedStore}>
			<VideoConferenceEnded type={type} status={status} createdBy={createdBy} rid='rid-1' users={users} />
		</Provider>
	);

describe('VideoConferenceEnded', () => {
	beforeAll(() => {
		mockedStore.dispatch(setUser(me));
	});

	beforeEach(() => {
		jest.clearAllMocks();
		usePexipCallStore.getState().leave();
		useCallStore.setState({ call: null, nativeAcceptedCallId: null });
	});

	afterAll(() => {
		useCallStore.setState({ call: null, nativeAcceptedCallId: null });
	});

	describe('direct call', () => {
		it.each([
			[2, true],
			[4, true],
			[3, false]
		] as [VideoConferenceStatus, boolean][])('with status %p shows not answered: %p', (status, notAnswered) => {
			renderEnded({ type: 'direct', status });
			expect(!!screen.queryByText(NOT_ANSWERED)).toBe(notAnswered);
		});

		it('offers to call again to the caller', () => {
			renderEnded({ type: 'direct', createdBy: me });
			expect(screen.getByText('Call again')).toBeTruthy();
			expect(screen.queryByText('Call back')).toBeNull();
		});

		it('offers to call back to the callee', () => {
			renderEnded({ type: 'direct', createdBy: other });
			expect(screen.getByText('Call back')).toBeTruthy();
			expect(screen.queryByText('Call again')).toBeNull();
		});

		it('does not list participants', () => {
			renderEnded({ type: 'direct', users: [participant] });
			expect(screen.queryByText('avatar:other')).toBeNull();
			expect(screen.queryByText('Joined')).toBeNull();
		});

		it('calls back outside any call', () => {
			renderEnded({ type: 'direct', createdBy: other });
			fireEvent.press(screen.getByText('Call back'));
			expect(mockShowInitCallActionSheet).toHaveBeenCalledTimes(1);
		});

		it('does not call back during a Pexip call', () => {
			usePexipCallStore.getState().open({ callId: 'pexip-1', url: 'https://pexip.example/call', server: 'server' });
			renderEnded({ type: 'direct', createdBy: other });
			fireEvent.press(screen.getByText('Call back'));
			expect(mockShowInitCallActionSheet).not.toHaveBeenCalled();
		});

		it('does not call back during a VoIP call', () => {
			useCallStore.setState({ nativeAcceptedCallId: 'voip-1' });
			renderEnded({ type: 'direct', createdBy: other });
			fireEvent.press(screen.getByText('Call back'));
			expect(mockShowInitCallActionSheet).not.toHaveBeenCalled();
		});
	});

	describe('group call', () => {
		it.each([
			[2, true],
			[4, true],
			[3, false]
		] as [VideoConferenceStatus, boolean][])(
			'without participants and status %p shows not answered: %p',
			(status, notAnswered) => {
				renderEnded({ status });
				expect(!!screen.queryByText(NOT_ANSWERED)).toBe(notAnswered);
			}
		);

		it('shows a single participant instead of not answered', () => {
			renderEnded({ status: 2, users: [participant] });
			expect(screen.getByText('avatar:other')).toBeTruthy();
			expect(screen.getByText('Joined')).toBeTruthy();
			expect(screen.queryByText(NOT_ANSWERED)).toBeNull();
		});

		it('does not offer to call back', () => {
			renderEnded({ createdBy: other });
			expect(screen.queryByText('Call back')).toBeNull();
			expect(screen.queryByText('Call again')).toBeNull();
		});
	});
});
