import { act, renderHook } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { Subject } from 'rxjs';

import { type RoomType } from '~/definitions/IRoom';
import { type TAnyMessageModel } from '~/definitions/IMessage';
import database from '~/lib/database';
import { mockedStore } from '~/reducers/mockedStore';
import { useMessages } from '~/views/RoomView/List/hooks/useMessages';

jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: { get: jest.fn() } } }));
jest.mock('~/lib/database/services/Message', () => ({ getMessageById: jest.fn(() => Promise.resolve(null)) }));
jest.mock('~/lib/database/services/Thread', () => ({ getThreadById: jest.fn(() => Promise.resolve(null)) }));
jest.mock('~/lib/methods/loadThreadMessages', () => ({
	subscribeThreadLoaded: jest.fn(() => () => {}),
	areOlderThreadMessagesMissing: jest.fn(() => false),
	loadOlderThreadMessages: jest.fn(),
	retainThreadPagination: jest.fn(() => jest.fn())
}));
jest.mock('~/lib/services/restApi', () => ({ readThreads: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/methods/helpers/debounce', () => {
	const actual = jest.requireActual('~/lib/methods/helpers/debounce');
	return { ...actual, useDebounce: (fn: (...args: unknown[]) => unknown) => Object.assign(fn, { cancel: jest.fn() }) };
});

const msg = (id: string): TAnyMessageModel => ({ id, ts: new Date('2024-01-01') }) as TAnyMessageModel;

const hostEmitsBySubscription: Subject<TAnyMessageModel[]>[] = [];
(database.active.get as jest.Mock).mockImplementation(() => ({
	query: jest.fn(() => ({
		observe: () => {
			const subject = new Subject<TAnyMessageModel[]>();
			hostEmitsBySubscription.push(subject);
			return subject;
		},
		fetch: jest.fn(() => Promise.resolve([])),
		fetchCount: jest.fn(() => Promise.resolve(0))
	}))
}));

const wrapper = ({ children }: { children: ReactNode }) => <Provider store={mockedStore}>{children}</Provider>;

it('keeps the messages of an anchored window after a release until the live window emits, with an upload pending', () => {
	const pendingMessages = { sending: [msg('upload-1')], failed: [] };
	const { result } = renderHook(
		() => {
			const tuple = useMessages({
				rid: 'ROOM',
				showMessageInMainThread: true,
				hideSystemMessages: [],
				serverVersion: '3.0.0',
				t: 'c' as RoomType,
				pendingMessages
			});
			const changes = useRef<string[][]>([]);
			useLayoutEffect(() => {
				changes.current.push(tuple[0].map(m => m.id));
			}, [tuple[0]]);
			return { tuple, changes };
		},
		{ wrapper }
	);
	act(() => hostEmitsBySubscription[hostEmitsBySubscription.length - 1].next([msg('live')]));
	act(() => result.current.tuple[3].setHighTs(1500));
	act(() => hostEmitsBySubscription[hostEmitsBySubscription.length - 1].next([msg('anchored-old')]));
	const before = result.current.changes.current.length;

	act(() => result.current.tuple[3].setHighTs(null));

	const afterRelease = result.current.changes.current.slice(before);
	expect(afterRelease).toEqual([]);

	act(() => hostEmitsBySubscription[hostEmitsBySubscription.length - 1].next([msg('live')]));

	expect(result.current.tuple[0].map(m => m.id)).toEqual(['upload-1', 'live']);
});
