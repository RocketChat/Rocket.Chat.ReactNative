import { type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { createStore } from 'redux';

import RoomView from '../index';
import { type IRoomViewProps, type IUseJumpToMessageResult } from '../definitions';
import { useJumpToMessage } from '../hooks/useJumpToMessage';
import { loadThreadMessages } from '~/lib/methods/loadThreadMessages';
import {
	createObservableQuery as mockCreateObservableQuery,
	createObservableRecord as mockCreateObservableRecord
} from '../testUtils/observableDatabase';

jest.mock('~/i18n', () => ({
	__esModule: true,
	default: { t: (key: string) => key }
}));

jest.mock('~/containers/Touch', () => {
	const { createElement } = require('react');
	const { Pressable } = require('react-native');
	return {
		__esModule: true,
		default: ({ children, ...props }: { children: ReactNode }) => createElement(Pressable, props, children)
	};
});

// The JoinCode modal is per-screen: the mock records which screen's ref was triggered.
jest.mock('../components/JoinCode', () => {
	const { createElement, useImperativeHandle, useState } = require('react');
	const { View } = require('react-native');
	return {
		__esModule: true,
		default: ({ ref }: { ref: { current: unknown } }) => {
			const [visible, setVisible] = useState(false);
			useImperativeHandle(ref, () => ({ show: () => setVisible(true) }));
			return visible ? createElement(View, { testID: 'join-code' }) : null;
		}
	};
});

// The List mock is the screen's probe: it reads this RoomView's `lastSeen` and sends through this
// RoomView's composer, so a per-screen value can be asserted per screen.
jest.mock('../List', () => {
	const { createElement, useContext } = require('react');
	const { Pressable, View } = require('react-native');
	const { LastSeenContext } = require('../stores/RoomScreenContext');
	const { useComposerTmid, useOnSendMessage } = require('~/containers/MessageComposer/ComposerStore');
	return {
		__esModule: true,
		default: () => {
			const lastSeen = useContext(LastSeenContext);
			const lastMessageFromAgent = require('../stores/RoomStoreContext').useRoomStore(
				(s: { room: { lastMessage?: { u?: unknown; token?: string } } }) =>
					!!(s.room.lastMessage && !s.room.lastMessage.token && s.room.lastMessage.u)
			);
			const tmid = useComposerTmid();
			const onSendMessage = useOnSendMessage();
			const screenName = tmid ? 'thread' : 'room';
			return createElement(View, null, [
				createElement(View, { key: 'seen', testID: `last-seen-${screenName}`, accessibilityLabel: String(lastSeen) }),
				createElement(View, {
					key: 'agent',
					testID: `agent-message-${screenName}`,
					accessibilityLabel: String(lastMessageFromAgent)
				}),
				createElement(Pressable, { key: 'send', testID: `send-${screenName}`, onPress: () => onSendMessage?.('hello') })
			]);
		}
	};
});
// The composer itself is out of scope here; the List probe is what sends through the screen's store.
jest.mock('~/containers/MessageComposer/MessageComposerContainer', () => ({
	MessageComposerContainer: 'MessageComposerContainer'
}));
jest.mock('../components/RoomMessageActions', () => ({ RoomMessageActions: 'RoomMessageActions' }));
jest.mock('../components/UploadProgress', () => ({ __esModule: true, default: 'UploadProgress' }));
jest.mock('../hooks/useRoomMessageHandlers', () => ({ useRoomMessageHandlers: () => ({}) }));
jest.mock('../components/RoomViewHeader/RoomViewHeader', () => ({ RoomViewHeader: () => null }));
jest.mock('../hooks/useRoomSubscription', () => ({ useRoomSubscription: jest.fn() }));
jest.mock('../hooks/useRoomAudioLifecycle', () => ({ useRoomAudioLifecycle: jest.fn() }));
jest.mock('../hooks/useRoomRemoved', () => ({ useRoomRemoved: jest.fn() }));
jest.mock('../hooks/useInAppFeedback', () => ({ useInAppFeedback: jest.fn() }));
jest.mock('../hooks/useOmnichannelPermissions', () => ({ useOmnichannelPermissions: jest.fn() }));
jest.mock('../hooks/useE2EEStatus', () => ({ useE2EEStatus: jest.fn(() => ({})) }));
jest.mock('../hooks/useMessageActions', () => ({ useMessageActions: jest.fn(() => ({ resetAction: jest.fn() })) }));
jest.mock('../hooks/useJumpToMessage', () => ({ useJumpToMessage: jest.fn(() => ({})) }));
jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({ showActionSheet: jest.fn(), hideActionSheet: jest.fn() })
}));
jest.mock('~/lib/methods/subscriptions/room', () => ({ __esModule: true, default: class RoomClass {} }));
jest.mock('~/lib/methods/helpers/getUidDirectMessage', () => ({
	getUidDirectMessage: jest.fn()
}));
jest.mock('~/lib/methods/helpers/getRoomTitle', () => ({
	getRoomTitle: jest.fn(() => 'Room Title')
}));
jest.mock('~/lib/methods/helpers/isGroupChat', () => ({
	isGroupChat: jest.fn(() => false)
}));
jest.mock('~/lib/methods/helpers/canAutoTranslate', () => ({
	canAutoTranslate: jest.fn(() => false)
}));
jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn(),
	logEvent: jest.fn(),
	events: {}
}));
jest.mock('~/lib/methods/isInviteSubscription', () => ({ isInviteSubscription: jest.fn(() => false) }));
jest.mock('../services/getMessages', () => ({ __esModule: true, default: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/methods/loadThreadMessages', () => ({ loadThreadMessages: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/methods/readMessages', () => ({ readMessages: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/methods/sendMessage', () => ({ sendMessage: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/methods/helpers/review', () => ({ Review: { pushPositiveEvent: jest.fn() } }));
jest.mock('~/lib/services/restApi', () => ({ joinRoom: jest.fn(() => Promise.resolve()), getUserInfo: jest.fn() }));
jest.mock('~/ee/omnichannel/lib', () => ({
	takeInquiry: jest.fn(() => Promise.resolve()),
	takeResume: jest.fn(() => Promise.resolve())
}));
jest.mock('~/lib/store/auxStore', () => ({
	store: {
		getState: () => ({
			server: { version: '6.1.0' },
			settings: {},
			login: { user: { id: 'u1', username: 'tester' } }
		})
	}
}));

const mockSubscriptionRows: { current: unknown[] } = { current: [] };

let mockCachedRecord: { row: unknown; record: ReturnType<typeof mockCreateObservableRecord>['record'] } | undefined;

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		active: {
			get: () => ({
				_cache: { get: (rid: string) => (mockCachedRecord?.record.rid === rid ? mockCachedRecord.record : undefined) },
				find: () => {
					const row = mockSubscriptionRows.current[0] as Record<string, unknown> | undefined;
					if (!row) {
						return Promise.reject(new Error('not found'));
					}
					if (mockCachedRecord?.row !== row) {
						mockCachedRecord = { row, record: mockCreateObservableRecord(row).record };
					}
					return Promise.resolve(mockCachedRecord.record);
				},
				query: () => mockCreateObservableQuery(() => mockSubscriptionRows.current).query
			})
		}
	}
}));

const RID = 'rid-shared';

const makeReduxStore = () =>
	createStore(() => ({
		login: { user: { id: 'u1', username: 'tester', token: 't', roles: [] }, isAuthenticated: true },
		server: { server: 'https://open.rocket.chat', version: '6.1.0' },
		settings: {},
		permissions: {},
		enterpriseModules: [],
		app: { isMasterDetail: false }
	}));

const makeProps = (params: Record<string, unknown>): IRoomViewProps =>
	({
		route: { params },
		navigation: { setOptions: jest.fn(), navigate: jest.fn(), goBack: jest.fn() }
	}) as unknown as IRoomViewProps;

/**
 * Renders the room screen plus, optionally, a thread screen on the same rid — the pair a user
 * gets after opening a thread. Re-render with `withThread: false` to unmount the thread screen.
 */
const renderRoomAndThread = ({
	startWithThread = true,
	rid = RID,
	type = 'c'
}: { startWithThread?: boolean; rid?: string; type?: string } = {}) => {
	const reduxStore = makeReduxStore();
	const roomParams = { rid, t: type, name: 'general', joinCodeRequired: true };
	const Screens = ({ withThread }: { withThread: boolean }) => (
		<Provider store={reduxStore}>
			{withThread ? <RoomView {...makeProps({ ...roomParams, tmid: 'tmid-1', name: 'thread' })} /> : null}
			<RoomView {...makeProps(roomParams)} />
		</Provider>
	);
	const { rerender } = render(<Screens withThread={startWithThread} />);
	return {
		openThread: () => rerender(<Screens withThread />),
		closeThread: () => rerender(<Screens withThread={false} />)
	};
};

describe('RoomView room and thread screens on the same rid', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockSubscriptionRows.current = [];
		mockCachedRecord = undefined;
		jest.mocked(loadThreadMessages).mockResolvedValue(undefined);
	});

	it('still opens the join-code modal from the room screen after the thread screen unmounts', async () => {
		const { closeThread } = renderRoomAndThread();

		closeThread();
		await waitFor(() => expect(screen.getByTestId('room-view-join-button')).toBeEnabled());
		fireEvent.press(screen.getByTestId('room-view-join-button'));

		expect(screen.getByTestId('join-code')).toBeOnTheScreen();
	});

	// `loading` is per-screen: a thread mounting mid-load must not disable the room screen's button.
	it('keeps the room screen footer enabled while a freshly mounted thread screen is still loading', async () => {
		// The thread's init never settles, so its screen stays in the loading state for the assertion.
		jest.mocked(loadThreadMessages).mockReturnValue(new Promise<void>(() => {}));
		const { openThread } = renderRoomAndThread({ startWithThread: false });
		await waitFor(() => expect(screen.getByTestId('room-view-join-button')).toBeEnabled());

		openThread();

		await waitFor(() => expect(screen.getAllByTestId('room-view-join-button').length).toBe(2));
		await waitFor(() => {
			const [, roomButton] = screen.getAllByTestId('room-view-join-button');
			expect(roomButton).toBeEnabled();
		});
		const [threadButton] = screen.getAllByTestId('room-view-join-button');
		expect(threadButton).toBeDisabled();
	});

	// `lastSeen` (the unread divider anchor) is per-screen: replying in a thread must not erase the
	// room screen's unread separator.
	it('keeps the room screen lastSeen when the thread screen sends a message', async () => {
		const ls = new Date('2026-01-01T00:00:00.000Z');
		const rid = 'rid-last-seen';
		// A joined room with unread activity: init() resolves with `ls` as the room screen's anchor.
		mockSubscriptionRows.current = [{ id: 'sub-1', rid, t: 'c', alert: true, ls }];
		renderRoomAndThread({ rid });

		await waitFor(() => expect(screen.getByTestId('last-seen-room').props.accessibilityLabel).toBe(String(ls)));

		fireEvent.press(screen.getByTestId('send-thread'));
		await act(async () => {});

		expect(screen.getByTestId('last-seen-thread').props.accessibilityLabel).toBe('null');
		expect(screen.getByTestId('last-seen-room').props.accessibilityLabel).toBe(String(ls));
	});

	it('reflects the Livechat agent-authored flag on both screens when the thread screen mounts first', async () => {
		const rid = 'rid-livechat-shared';
		mockSubscriptionRows.current = [{ id: 'sub-1', rid, t: 'l', lastMessage: { u: { _id: 'agent-1' } } }];
		renderRoomAndThread({ rid, type: 'l', startWithThread: true });

		await waitFor(() => expect(screen.getByTestId('agent-message-room').props.accessibilityLabel).toBe('true'));
		expect(screen.getByTestId('agent-message-thread').props.accessibilityLabel).toBe('true');
	});
});

it('drops the jumps that wait for the login when the user touches the room', async () => {
	const cancelWaitingJumps = jest.fn();
	jest.mocked(useJumpToMessage).mockReturnValue({ cancelWaitingJumps } as unknown as IUseJumpToMessageResult);
	renderRoomAndThread({ startWithThread: false });
	await act(async () => {});

	fireEvent(screen.getByTestId('room-view'), 'touchStart');

	expect(cancelWaitingJumps).toHaveBeenCalledTimes(1);
});
