import { act, render } from '@testing-library/react-native';
import { of } from 'rxjs';

import database from '~/lib/database';
import { createObservableRecord } from '../../testUtils/observableDatabase';
import { createRoomStore, observeRoom } from '../../stores/RoomStore';
import { RoomScreenContext } from '../../stores/RoomScreenContext';
import { RoomStoreContext } from '../../stores/RoomStoreContext';
import { MessageRow } from '../MessageRow';

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: { active: { get: jest.fn() } }
}));
jest.mock('../../services/getMessages', () => ({
	__esModule: true,
	default: jest.fn(() => Promise.resolve())
}));
jest.mock('~/lib/methods/loadThreadMessages', () => ({
	loadThreadMessages: jest.fn(() => Promise.resolve())
}));
jest.mock('~/lib/methods/readMessages', () => ({
	readMessages: jest.fn(() => Promise.resolve())
}));
jest.mock('~/lib/services/restApi', () => ({
	getUserInfo: jest.fn()
}));
jest.mock('~/lib/methods/helpers/getUidDirectMessage', () => ({
	getUidDirectMessage: jest.fn(() => 'uid-1')
}));
jest.mock('~/lib/methods/helpers/isGroupChat', () => ({
	isGroupChat: jest.fn(() => false)
}));
jest.mock('~/lib/methods/helpers/canAutoTranslate', () => ({
	canAutoTranslate: jest.fn(() => true)
}));
jest.mock('~/lib/methods/isInviteSubscription', () => ({
	isInviteSubscription: jest.fn(() => false)
}));
jest.mock('~/lib/methods/helpers/log', () => jest.fn());

jest.mock('react-redux', () => ({
	useSelector: jest.fn(() => undefined),
	useDispatch: () => jest.fn()
}));
const mockMessage = jest.fn();
const mockMessageMount = jest.fn();
const mockUploadStatus = jest.fn();
jest.mock('~/containers/message', () => {
	const { useContext, useState } = require('react');
	const { UploadStatusContext } = require('~/containers/message/components/UploadStatus');
	const MockMessage = (props: unknown) => {
		useState(mockMessageMount);
		mockUploadStatus(useContext(UploadStatusContext));
		mockMessage(props);
		return null;
	};
	return { __esModule: true, default: MockMessage };
});
jest.mock('../../LoadMore', () => ({ __esModule: true, default: () => null }));

const mockGet = database.active.get as jest.Mock;

const setupObserve = () => {
	const { record, emit } = createObservableRecord({});
	const find = jest.fn(() => Promise.resolve(record));
	mockGet.mockReturnValue({ find });
	return { emit };
};

describe('MessageRow', () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	it('re-renders with fresh isIgnored when the same room instance re-emits a mutated ignored list', async () => {
		const { emit } = setupObserve();
		const sub: any = { id: 'sub-1', rid: 'rid-1', t: 'c', ignored: [] };
		const item: any = { id: 'msg-1', ts: new Date('2024-01-01T10:00:00Z'), u: { _id: 'author-1' } };
		const store = createRoomStore({ rid: 'rid-1', initialRoom: sub });
		observeRoom('rid-1', store);
		await act(async () => {});

		render(
			<RoomStoreContext.Provider value={store}>
				<RoomScreenContext.Provider value={{ loading: false, lastSeen: null, clearLastSeen: jest.fn() }}>
					<MessageRow item={item} previousItem={undefined as any} onLongPress={jest.fn()} />
				</RoomScreenContext.Provider>
			</RoomStoreContext.Provider>
		);

		act(() => emit(sub));
		expect(mockMessage).toHaveBeenLastCalledWith(expect.objectContaining({ isIgnored: false }));

		// Same instance, same ref — mirrors WatermelonDB's mutate-in-place re-emit.
		sub.ignored = ['author-1'];
		act(() => emit(sub));

		expect(mockMessage).toHaveBeenLastCalledWith(expect.objectContaining({ isIgnored: true }));
	});
	it('only re-renders for unread changes that change this message badge', async () => {
		const { emit } = setupObserve();
		const sub: any = { id: 'sub-1', rid: 'rid-1', t: 'c', tunread: [], tunreadUser: [], tunreadGroup: [] };
		const item: any = { id: 'msg-1', ts: new Date('2024-01-01T10:00:00Z'), u: { _id: 'author-1' } };
		const store = createRoomStore({ rid: 'rid-1', initialRoom: sub });
		const cleanup = observeRoom('rid-1', store);
		await act(async () => {});

		render(
			<RoomStoreContext.Provider value={store}>
				<RoomScreenContext.Provider value={{ loading: false, lastSeen: null, clearLastSeen: jest.fn() }}>
					<MessageRow item={item} previousItem={undefined as any} onLongPress={jest.fn()} />
				</RoomScreenContext.Provider>
			</RoomStoreContext.Provider>
		);
		expect(mockMessage).toHaveBeenLastCalledWith(expect.objectContaining({ threadBadgeColor: undefined }));
		mockMessage.mockClear();

		sub.tunread = ['other-thread'];
		sub.tunreadUser = ['other-thread'];
		sub.tunreadGroup = ['other-thread'];
		act(() => emit(sub));
		expect(mockMessage).not.toHaveBeenCalled();

		sub.tunread = ['other-thread', item.id];
		act(() => emit(sub));
		expect(mockMessage).toHaveBeenCalledTimes(1);
		expect(mockMessage).toHaveBeenLastCalledWith(expect.objectContaining({ threadBadgeColor: expect.any(String) }));

		sub.tunread = ['other-thread'];
		act(() => emit(sub));
		expect(mockMessage).toHaveBeenCalledTimes(2);
		expect(mockMessage).toHaveBeenLastCalledWith(expect.objectContaining({ threadBadgeColor: undefined }));
		cleanup();
	});

	it('keeps the message mounted when its upload row turns into the sent row', async () => {
		setupObserve();
		const store = createRoomStore({ rid: 'rid-1', initialRoom: { id: 'sub-1', rid: 'rid-1', t: 'c' } as any });
		const cleanup = observeRoom('rid-1', store);
		await act(async () => {});
		const temp: any = { id: 'upload-1', ts: new Date('2024-01-01T10:00:00Z'), u: { _id: 'author-1' } };
		const sent: any = { id: 'msg-1', ts: new Date('2024-01-01T10:00:01Z'), u: { _id: 'author-1' } };
		const upload: any = { id: 'upload-1', progress: 40, error: false, observe: () => of({ progress: 40 }) };
		const onLongPress = jest.fn();
		const renderRow = (props: { item: any; upload?: any }) => (
			<RoomStoreContext.Provider value={store}>
				<RoomScreenContext.Provider value={{ loading: false, lastSeen: null, clearLastSeen: jest.fn() }}>
					<MessageRow previousItem={undefined as any} onLongPress={onLongPress} {...props} />
				</RoomScreenContext.Provider>
			</RoomStoreContext.Provider>
		);

		const { rerender } = render(renderRow({ item: temp, upload }));
		expect(mockUploadStatus).toHaveBeenLastCalledWith(expect.objectContaining({ progress: 40, error: false }));
		expect(mockMessage).toHaveBeenLastCalledWith(expect.not.objectContaining({ onLongPress }));

		rerender(renderRow({ item: sent }));
		expect(mockUploadStatus).toHaveBeenLastCalledWith(null);
		expect(mockMessage).toHaveBeenLastCalledWith(expect.objectContaining({ item: sent, onLongPress }));
		expect(mockMessageMount).toHaveBeenCalledTimes(1);
		cleanup();
	});
});
