import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { VideoConferenceStatus } from '~/definitions/IVideoConference';
import { emitter } from '~/lib/methods/helpers/emitter';
import { MessageRoomProvider } from '~/containers/message/stores/MessageRoomStore';
import sdk from '~/lib/services/sdk';
import VideoConferenceBlock from '..';

jest.mock('~/lib/services/sdk', () => ({ __esModule: true, default: { get: jest.fn() } }));
const mockShowInitCallActionSheet = jest.fn();
const mockIsInActiveVoipCall = jest.fn(() => false);
jest.mock('~/lib/hooks/useVideoConf', () => ({ useVideoConf: () => ({ showInitCallActionSheet: mockShowInitCallActionSheet }) }));
jest.mock('~/lib/services/voip/isInActiveVoipCall', () => ({ useIsInActiveVoipCall: () => mockIsInActiveVoipCall() }));
jest.mock('~/lib/hooks/useAppSelector', () => ({ useAppSelector: (fn: any) => fn({ login: { user: { username: 'me' } } }) }));
jest.mock('~/containers/Avatar', () => () => null);
jest.mock('~/containers/Touch', () => {
	const { Pressable } = jest.requireActual('react-native');
	return { __esModule: true, default: Pressable };
});
jest.mock('~/lib/hooks/useSetting', () => ({ useSetting: () => undefined }));

const mockedGet = sdk.get as jest.Mock;
const mockOnDiscussionPress = jest.fn();

const renderBlock = ({ rid }: { rid?: string } = {}) =>
	render(
		<MessageRoomProvider rid={rid} handlers={{ onDiscussionPress: mockOnDiscussionPress }}>
			<VideoConferenceBlock callId='call1' blockId='call1' />
		</MessageRoomProvider>
	);

const calling = {
	success: true,
	type: 'direct',
	status: VideoConferenceStatus.CALLING,
	users: [],
	createdBy: { _id: 'u1', username: 'me' },
	rid: 'rid1'
};
const started = { ...calling, status: VideoConferenceStatus.STARTED, users: [{ _id: 'u1', username: 'me', name: 'Me' }] };
const ended = (status: VideoConferenceStatus) => ({ ...calling, status, endedAt: '2026-01-01' });

describe('VideoConferenceBlock', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockIsInActiveVoipCall.mockReturnValue(false);
	});

	it('reloads the call info when the room videoconf stream reports this call', async () => {
		mockedGet.mockResolvedValueOnce(calling).mockResolvedValueOnce(started);
		renderBlock();
		await screen.findByText('Waiting for answer');

		act(() => emitter.emit('videoConfUpdated', 'call1'));

		await waitFor(() => expect(screen.getByText('Join')).toBeTruthy());
		expect(mockedGet).toHaveBeenCalledTimes(2);
	});

	it('ignores stream updates for other calls', async () => {
		mockedGet.mockResolvedValue(calling);
		renderBlock();
		await screen.findByText('Waiting for answer');

		act(() => emitter.emit('videoConfUpdated', 'other'));

		expect(mockedGet).toHaveBeenCalledTimes(1);
	});

	it('reloads the call info when the room reconnects', async () => {
		mockedGet.mockResolvedValueOnce(calling).mockResolvedValueOnce(started);
		renderBlock();
		await screen.findByText('Waiting for answer');

		act(() => emitter.emit('roomReconnected', 'rid1'));

		await waitFor(() => expect(screen.getByText('Join')).toBeTruthy());
		expect(mockedGet).toHaveBeenCalledTimes(2);
	});

	it('ignores reconnects of other rooms once the call is loaded', async () => {
		mockedGet.mockResolvedValue(calling);
		renderBlock();
		await screen.findByText('Waiting for answer');

		act(() => emitter.emit('roomReconnected', 'other-rid'));

		expect(mockedGet).toHaveBeenCalledTimes(1);
	});

	describe('reloads on reconnect a card whose first load failed', () => {
		beforeEach(() => {
			mockedGet.mockRejectedValueOnce({ success: false, error: 'offline' }).mockResolvedValueOnce(started);
		});

		it('when its own room reconnects', async () => {
			renderBlock({ rid: 'rid1' });
			await screen.findByText('Waiting for server connection');

			act(() => emitter.emit('roomReconnected', 'other-rid'));
			expect(mockedGet).toHaveBeenCalledTimes(1);

			act(() => emitter.emit('roomReconnected', 'rid1'));

			await waitFor(() => expect(screen.getByText('Join')).toBeTruthy());
			expect(mockedGet).toHaveBeenCalledTimes(2);
		});

		it('when any room reconnects and its room is unknown', async () => {
			renderBlock();
			await screen.findByText('Waiting for server connection');

			act(() => emitter.emit('roomReconnected', 'other-rid'));

			await waitFor(() => expect(screen.getByText('Join')).toBeTruthy());
			expect(mockedGet).toHaveBeenCalledTimes(2);
		});
	});

	it('stops listening once unmounted', async () => {
		const listenerCounts = () => [
			emitter.all.get('videoConfUpdated')?.length ?? 0,
			emitter.all.get('roomReconnected')?.length ?? 0
		];
		const before = listenerCounts();
		mockedGet.mockResolvedValue(calling);
		const { unmount } = renderBlock();
		await screen.findByText('Waiting for answer');
		expect(listenerCounts()).not.toEqual(before);

		unmount();

		expect(listenerCounts()).toEqual(before);
	});

	it.each([
		['Calling...', calling],
		['Call ongoing', started],
		['Call ended', ended(VideoConferenceStatus.ENDED)]
	])('labels the card "%s"', async (label, info) => {
		mockedGet.mockResolvedValue(info);
		renderBlock();
		expect(await screen.findByText(label)).toBeTruthy();
	});

	it('hides the join discussion button when the call has no discussion', async () => {
		mockedGet.mockResolvedValue(calling);
		renderBlock();
		await screen.findByText('Waiting for answer');
		expect(screen.queryByTestId('video-conf-join-discussion')).toBeNull();
	});

	it('opens the discussion through the room handler on press', async () => {
		mockedGet.mockResolvedValue({ ...calling, discussionRid: 'disc1' });
		renderBlock();

		fireEvent.press(await screen.findByTestId('video-conf-join-discussion'));

		expect(mockOnDiscussionPress).toHaveBeenCalledWith('disc1');
	});

	it.each([
		['ended', { ...ended(VideoConferenceStatus.ENDED), discussionRid: 'disc1' }],
		['outgoing', { ...started, type: 'videoconference', discussionRid: 'disc1' }]
	])('opens the discussion from the %s card', async (_, info) => {
		mockedGet.mockResolvedValue(info);
		renderBlock();

		fireEvent.press(await screen.findByTestId('video-conf-join-discussion'));

		expect(mockOnDiscussionPress).toHaveBeenCalledWith('disc1');
	});

	it('hides the join discussion button when no discussion handler is provided', async () => {
		mockedGet.mockResolvedValue({ ...calling, discussionRid: 'disc1' });
		render(
			<MessageRoomProvider>
				<VideoConferenceBlock callId='call1' blockId='call1' />
			</MessageRoomProvider>
		);
		await screen.findByText('Waiting for answer');
		expect(screen.queryByTestId('video-conf-join-discussion')).toBeNull();
	});

	it('hides the participants of an ongoing call when nobody has joined', async () => {
		mockedGet.mockResolvedValue({
			...started,
			type: 'videoconference',
			users: [{ _id: 'u2', username: 'bob', name: 'Bob', joined: false }]
		});
		renderBlock();
		await screen.findByText('Join');
		expect(screen.queryByText('Joined')).toBeNull();
	});

	it.each([VideoConferenceStatus.EXPIRED, VideoConferenceStatus.DECLINED])(
		'shows "not answered" for an ended call with status %i',
		async status => {
			mockedGet.mockResolvedValue(ended(status));
			renderBlock();
			expect(await screen.findByText('Call was not answered')).toBeTruthy();
		}
	);

	it('hides "not answered" for a call that ended normally', async () => {
		mockedGet.mockResolvedValue(ended(VideoConferenceStatus.ENDED));
		renderBlock();
		await screen.findByText('Call again');
		expect(screen.queryByText('Call was not answered')).toBeNull();
	});

	it.each([[[]], [[{ _id: 'u1', username: 'me', name: 'Me' }]]])(
		'shows "not answered" for a group call that ended with users %j',
		async users => {
			mockedGet.mockResolvedValue({ ...ended(VideoConferenceStatus.ENDED), type: 'videoconference', users });
			renderBlock();
			expect(await screen.findByText('Call was not answered')).toBeTruthy();
		}
	);

	it('shows "not answered" for a group call whose members never joined', async () => {
		mockedGet.mockResolvedValue({
			...ended(VideoConferenceStatus.EXPIRED),
			type: 'videoconference',
			users: [
				{ _id: 'u2', username: 'bob', name: 'Bob', joined: false },
				{ _id: 'u3', username: 'eve', name: 'Eve', joined: false }
			]
		});
		renderBlock();
		expect(await screen.findByText('Call was not answered')).toBeTruthy();
	});

	it('shows participants for a group call when someone other than the author joined', async () => {
		mockedGet.mockResolvedValue({
			...ended(VideoConferenceStatus.ENDED),
			type: 'videoconference',
			users: [
				{ _id: 'u1', username: 'me', name: 'Me' },
				{ _id: 'u2', username: 'bob', name: 'Bob', joined: false },
				{ _id: 'u3', username: 'eve', name: 'Eve', joined: true }
			]
		});
		renderBlock();
		expect(await screen.findByText('Joined')).toBeTruthy();
		expect(screen.queryByText('Call was not answered')).toBeNull();
	});

	it('lists participants without a joined flag on an ongoing group call', async () => {
		mockedGet.mockResolvedValue({ ...started, type: 'videoconference' });
		renderBlock();
		expect(await screen.findByText('Joined')).toBeTruthy();
	});

	it('lists only the joined participants of an ended group call', async () => {
		const notJoined = ['x1', 'x2', 'x3'].map(username => ({ _id: username, username, name: username, joined: false }));
		mockedGet.mockResolvedValue({
			...ended(VideoConferenceStatus.ENDED),
			type: 'videoconference',
			users: [{ _id: 'u1', username: 'me', name: 'Me' }, { _id: 'u2', username: 'bob', name: 'Bob', joined: true }, ...notJoined]
		});
		renderBlock();
		await screen.findByText('Joined');
		expect(screen.queryByText(/^\+\d/)).toBeNull();
	});

	it.each([
		['Call again', { _id: 'u1', username: 'me' }],
		['Call back', { _id: 'u2', username: 'bob' }]
	])('disables "%s" while in an active VoIP call', async (label, createdBy) => {
		mockIsInActiveVoipCall.mockReturnValue(true);
		mockedGet.mockResolvedValue({ ...ended(VideoConferenceStatus.ENDED), createdBy });
		renderBlock();

		const button = await screen.findByText(label);
		expect(button).toBeDisabled();
		fireEvent.press(button);
		expect(mockShowInitCallActionSheet).not.toHaveBeenCalled();
	});

	it('enables "Call again" outside a VoIP call', async () => {
		mockedGet.mockResolvedValue(ended(VideoConferenceStatus.ENDED));
		renderBlock();

		fireEvent.press(await screen.findByText('Call again'));
		expect(mockShowInitCallActionSheet).toHaveBeenCalled();
	});

	describe('finished calls while the room stays open', () => {
		const room = (isCardOnScreen: boolean) => (
			<MessageRoomProvider rid='rid1' handlers={{ onDiscussionPress: mockOnDiscussionPress }}>
				{isCardOnScreen ? <VideoConferenceBlock callId='call1' blockId='call1' /> : null}
			</MessageRoomProvider>
		);
		const openRoomWithCard = async (label: string) => {
			render(room(true));
			await screen.findByText(label);
		};
		const scrollCardAway = () => screen.rerender(room(false));
		const scrollCardBack = () => screen.rerender(room(true));
		const finished = ended(VideoConferenceStatus.ENDED);
		const finishedWithDiscussion = { ...finished, discussionRid: 'disc1' };

		beforeEach(() => {
			mockedGet.mockReset();
		});

		it.each([VideoConferenceStatus.EXPIRED, VideoConferenceStatus.ENDED, VideoConferenceStatus.DECLINED])(
			'shows a card with final status %i at once when it scrolls back, without a request',
			async status => {
				mockedGet.mockResolvedValue(ended(status));
				await openRoomWithCard('Call ended');

				scrollCardAway();
				scrollCardBack();

				expect(screen.getByText('Call ended')).toBeTruthy();
				await act(async () => {});
				expect(mockedGet).toHaveBeenCalledTimes(1);
			}
		);

		it('requests the call again when the room is reopened', async () => {
			mockedGet.mockResolvedValue(finished);
			await openRoomWithCard('Call ended');
			screen.unmount();

			await openRoomWithCard('Call ended');

			expect(mockedGet).toHaveBeenCalledTimes(2);
		});

		it('requests the call again when it was updated while the card was off screen', async () => {
			mockedGet.mockResolvedValueOnce(finished).mockResolvedValueOnce(finishedWithDiscussion);
			await openRoomWithCard('Call ended');
			scrollCardAway();

			act(() => emitter.emit('videoConfUpdated', 'call1'));
			scrollCardBack();

			expect(await screen.findByTestId('video-conf-join-discussion')).toBeTruthy();
			expect(mockedGet).toHaveBeenCalledTimes(2);
		});

		it.each([
			['an end date but no final status', { ...started, endedAt: '2026-01-01' }, 'Call ended'],
			['a final status but no end date', { ...started, status: VideoConferenceStatus.ENDED }, 'Call ongoing']
		])('requests a call with %s again when its card scrolls back', async (_, unfinished, label) => {
			mockedGet.mockResolvedValueOnce(unfinished).mockResolvedValueOnce(ended(VideoConferenceStatus.DECLINED));
			await openRoomWithCard(label);

			scrollCardAway();
			scrollCardBack();

			expect(await screen.findByText('Call was not answered')).toBeTruthy();
			expect(mockedGet).toHaveBeenCalledTimes(2);
		});

		it('reloads a card that scrolled back when its call is updated', async () => {
			mockedGet.mockResolvedValueOnce(finished).mockResolvedValueOnce(finishedWithDiscussion);
			await openRoomWithCard('Call ended');
			scrollCardAway();
			scrollCardBack();

			act(() => emitter.emit('videoConfUpdated', 'call1'));

			expect(await screen.findByTestId('video-conf-join-discussion')).toBeTruthy();
			expect(mockedGet).toHaveBeenCalledTimes(2);
		});

		it('keeps a card that scrolled back when its reload fails, and reloads it on reconnect', async () => {
			mockedGet
				.mockResolvedValueOnce(finished)
				.mockRejectedValueOnce({ success: false, error: 'offline' })
				.mockResolvedValueOnce(finishedWithDiscussion);
			await openRoomWithCard('Call ended');
			scrollCardAway();
			scrollCardBack();

			act(() => emitter.emit('videoConfUpdated', 'call1'));
			await act(async () => {});

			expect(mockedGet).toHaveBeenCalledTimes(2);
			expect(screen.getByText('Call ended')).toBeTruthy();
			expect(screen.queryByText('Waiting for server connection')).toBeNull();

			act(() => emitter.emit('roomReconnected', 'rid1'));

			expect(await screen.findByTestId('video-conf-join-discussion')).toBeTruthy();
			expect(mockedGet).toHaveBeenCalledTimes(3);
		});

		it('reloads only the live calls when the room reconnects', async () => {
			mockedGet.mockImplementation((_path: string, { callId }: { callId: string }) =>
				Promise.resolve(callId === 'live' ? started : finished)
			);
			render(
				<MessageRoomProvider rid='rid1'>
					<VideoConferenceBlock callId='done' blockId='done' />
					<VideoConferenceBlock callId='live' blockId='live' />
				</MessageRoomProvider>
			);
			await screen.findByText('Call ended');
			await screen.findByText('Call ongoing');
			mockedGet.mockClear();

			act(() => emitter.emit('roomReconnected', 'rid1'));
			await act(async () => {});

			expect(mockedGet.mock.calls.map(([, { callId }]) => callId)).toEqual(['live']);
		});
	});
});
