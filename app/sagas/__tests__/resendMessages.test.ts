import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import { applyMiddleware, combineReducers, createStore, type Store } from 'redux';
import createSagaMiddleware, { type Task } from 'redux-saga';

import { connectRequest, connectSuccess, disconnect } from '~/actions/connect';
import { encryptionSet } from '~/actions/encryption';
import { deleteAccount, loginRequest, loginSuccess, logout } from '~/actions/login';
import { roomsRequest } from '~/actions/rooms';
import { APP_STATE } from '~/actions/actionsTypes';
import { E2E_MESSAGE_TYPE } from '~/lib/constants/keys';
import { messagesStatus } from '~/lib/constants/messagesStatus';
import database from '~/lib/database';
import Message from '~/lib/database/model/Message';
import Subscription from '~/lib/database/model/Subscription';
import Thread from '~/lib/database/model/Thread';
import ThreadMessage from '~/lib/database/model/ThreadMessage';
import appSchema from '~/lib/database/schema/app';
import { Encryption } from '~/lib/encryption';
import { getRooms } from '~/lib/methods/getRooms';
import mergeSubscriptionsRooms from '~/lib/methods/helpers/mergeSubscriptionsRooms';
import { loadThreadMessages } from '~/lib/methods/loadThreadMessages';
import { resendMessage, sendMessage } from '~/lib/methods/sendMessage';
import { getThreadMessages } from '~/lib/services/restApi';
import sdk from '~/lib/services/sdk';
import { initStore } from '~/lib/store/auxStore';
import connectReducer from '~/reducers/connect';
import loginReducer from '~/reducers/login';
import resendMessagesSaga from '../resendMessages';
import roomsSaga from '../rooms';

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: { host: 'https://first.workspace', currentLogin: { userId: 'user-id' }, post: jest.fn(), get: jest.fn() }
}));
jest.mock('~/lib/services/restApi', () => ({
	getSingleMessage: (msgId: string) => jest.requireMock('~/lib/services/sdk').default.get('chat.getMessage', { msgId }),
	getThreadMessages: jest.fn()
}));
jest.mock('~/lib/encryption', () => ({
	Encryption: { encryptMessage: jest.fn(), decryptMessages: (messages: unknown[]) => Promise.resolve(messages) }
}));
jest.mock('~/lib/methods/getRooms', () => ({ getRooms: jest.fn() }));
jest.mock('~/lib/methods/subscribeRooms', () => ({ subscribeRooms: jest.fn() }));
jest.mock('~/lib/methods/helpers/mergeSubscriptionsRooms', () => jest.fn());
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));

const FIRST_WORKSPACE = 'https://first.workspace';
const ROOM_ID = 'room-id';
const USER = { id: 'user-id', username: 'rocket.cat', name: 'Rocket Cat' };

const post = sdk.post as jest.Mock;
const get = sdk.get as jest.Mock;
const encryptMessage = Encryption.encryptMessage as jest.Mock;
const mockSdk = sdk as unknown as { host: string | null; currentLogin: object | null };

const accepted = () => Promise.resolve({ success: true, message: {} });
const connectionLost = () => Promise.reject(new TypeError('Network request failed'));
const refusedByServer = () => Promise.reject({ status: 400, data: { success: false, error: 'You_have_been_muted' } });
const rateLimited = (seconds: number) => () =>
	Promise.reject({
		status: 429,
		data: { success: false, error: `Error, too many requests. Please slow down. You must wait ${seconds} seconds before trying.` }
	});

const createWorkspaceDatabase = () =>
	new Database({
		adapter: new LokiJSAdapter({
			schema: appSchema,
			useWebWorker: false,
			useIncrementalIndexedDB: false,
			extraLokiOptions: { autosave: false }
		}),
		modelClasses: [Message, ThreadMessage, Thread, Subscription]
	}) as typeof database.active;

let store: Store;
let task: Task;
let roomsTask: Task;
let db: typeof database.active;

const settle = (milliseconds = 0) => jest.advanceTimersByTimeAsync(milliseconds);

const createRecord = (table: 'messages' | 'subscriptions', raw: Record<string, unknown>) =>
	db.write(async () => {
		const collection = db.get(table);
		await collection.create((record: any) => {
			record._raw = sanitizedRaw({ rid: ROOM_ID, ts: 0, u: JSON.stringify({ _id: USER.id }), ...raw } as any, collection.schema);
		});
	});

const storedMessage = async (text: string) => {
	const messages = await db.get('messages').query().fetch();
	return messages.find(({ msg }) => msg === text)!;
};

const postedTexts = () => post.mock.calls.map(([, { message }]) => message.msg);

const loseConnection = () => {
	post.mockImplementation(connectionLost);
	store.dispatch(disconnect());
};

const reconnect = (answer: () => Promise<unknown> = accepted) => {
	post.mockReset();
	post.mockImplementation(answer);
	store.dispatch(connectRequest());
	store.dispatch(connectSuccess());
	store.dispatch(loginRequest({ resume: 'token' }));
	store.dispatch(loginSuccess(USER));
};

const failOffline = async (...texts: string[]) => {
	loseConnection();
	for (const text of texts) {
		await sendMessage(ROOM_ID, text, undefined, USER);
		await settle(1);
	}
};

const hangingAnswer = () => {
	let fail: () => void = () => undefined;
	let accept: () => void = () => undefined;
	const answer = new Promise((resolve, reject) => {
		accept = () => resolve({ success: true, message: {} });
		fail = () => reject(new TypeError('Network request failed'));
	});
	return { answer, accept, fail };
};

beforeEach(() => {
	jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
	post.mockReset();
	get.mockReset();
	get.mockImplementation(refusedByServer);
	encryptMessage.mockReset();
	encryptMessage.mockImplementation(message => Promise.resolve(message));
	mockSdk.host = FIRST_WORKSPACE;
	mockSdk.currentLogin = { userId: 'user-id' };
	db = createWorkspaceDatabase();
	jest.replaceProperty(database, 'active', db);

	const sagaMiddleware = createSagaMiddleware();
	store = createStore(
		combineReducers({
			login: loginReducer as any,
			meteor: connectReducer as any,
			settings: () => ({ E2E_Enable: true }),
			server: () => ({ version: '8.7.0' }),
			room: () => ({ subscribedRoom: '' })
		}),
		applyMiddleware(sagaMiddleware)
	);
	initStore(store);
	task = sagaMiddleware.run(resendMessagesSaga);
	roomsTask = sagaMiddleware.run(roomsSaga);
	reconnect();
});

afterEach(() => {
	task.cancel();
	roomsTask.cancel();
	jest.restoreAllMocks();
	jest.useRealTimers();
});

describe('messages that failed for lack of connection', () => {
	it('are sent in the order they were written, once each, and lose the error', async () => {
		await failOffline('first', 'second', 'third');
		expect((await storedMessage('first')).status).toBe(messagesStatus.ERROR);

		reconnect();
		await settle(5000);

		expect(postedTexts()).toEqual(['first', 'second', 'third']);
		expect((await storedMessage('first')).status).toBe(messagesStatus.SENT);
		expect((await storedMessage('third')).status).toBe(messagesStatus.SENT);

		reconnect();
		await settle(5000);
		expect(post).not.toHaveBeenCalled();
	});

	it('keep the pace under five sends per second', async () => {
		await failOffline('1', '2', '3', '4', '5', '6', '7', '8');

		reconnect();
		await settle(999);

		expect(post.mock.calls.length).toBeGreaterThan(1);
		expect(post.mock.calls.length).toBeLessThan(5);
	});

	it('wait as long as the server asks when it rate limits, then go on in order', async () => {
		await failOffline('first', 'second');

		reconnect(rateLimited(30));
		await settle(29_000);
		expect(postedTexts()).toEqual(['first']);

		post.mockImplementation(accepted);
		await settle(5000);
		expect(postedTexts()).toEqual(['first', 'first', 'second']);
	});

	it('are resent automatically only once, leaving the ones not tried yet for the next reconnection', async () => {
		await failOffline('first', 'second');

		reconnect(connectionLost);
		await settle(5000);
		expect(postedTexts()).toEqual(['first']);
		expect((await storedMessage('first')).status).toBe(messagesStatus.ERROR);

		reconnect();
		await settle(5000);
		expect(postedTexts()).toEqual(['second']);
	});

	it('are resent again after a manual Resend also failed for lack of connection', async () => {
		await failOffline('hello');
		reconnect(connectionLost);
		await settle(5000);
		await resendMessage(await storedMessage('hello'));

		reconnect();
		await settle(5000);

		expect(postedTexts()).toEqual(['hello']);
	});

	it('include one still unanswered at the reconnection that fails afterwards', async () => {
		const { answer, fail } = hangingAnswer();
		store.dispatch(disconnect());
		post.mockImplementation(() => answer);
		const sending = sendMessage(ROOM_ID, 'slow', undefined, USER);
		await settle();

		reconnect();
		await settle(20_000);
		expect(post).not.toHaveBeenCalled();

		fail();
		await sending;
		await settle(1000);
		expect(postedTexts()).toEqual(['slow']);
		expect((await storedMessage('slow')).status).toBe(messagesStatus.SENT);
	});

	it('include one left as sending when the app was closed', async () => {
		await createRecord('messages', { id: 'left', msg: 'left', status: messagesStatus.TEMP, resend_on_reconnect: true });

		reconnect();
		await settle(1000);

		expect(postedTexts()).toEqual(['left']);
	});

	it('include one sent before the login finished, which the server answers with 401', async () => {
		mockSdk.currentLogin = null;
		post.mockImplementation(() => Promise.reject({ status: 401, data: {} }));
		await sendMessage(ROOM_ID, 'early', undefined, USER);
		mockSdk.currentLogin = { userId: 'user-id' };

		reconnect();
		await settle(1000);

		expect(postedTexts()).toEqual(['early']);
	});

	it('are not overtaken by later ones while the oldest is still unanswered', async () => {
		const { answer, fail } = hangingAnswer();
		store.dispatch(disconnect());
		post.mockImplementation(() => answer);
		const sending = sendMessage(ROOM_ID, 'first', undefined, USER);
		await settle(1);
		post.mockImplementation(connectionLost);
		await sendMessage(ROOM_ID, 'second', undefined, USER);

		reconnect();
		await settle(30_000);
		expect(post).not.toHaveBeenCalled();

		fail();
		await sending;
		await settle(1000);
		expect(postedTexts()).toEqual(['first', 'second']);
	});

	it('go out in order after a send that never gets an answer is given up', async () => {
		store.dispatch(disconnect());
		post.mockImplementation(() => new Promise(() => undefined));
		sendMessage(ROOM_ID, 'first', undefined, USER);
		await settle(1);
		await failOffline('second');

		reconnect();
		await settle(90_000);

		expect(postedTexts()).toEqual(['first', 'second']);
		expect((await storedMessage('first')).status).toBe(messagesStatus.SENT);
	});

	it('are not blocked by one whose encryption never finishes', async () => {
		await failOffline('first', 'second');
		encryptMessage.mockImplementation(message =>
			message.msg === 'first' ? new Promise(() => undefined) : Promise.resolve(message)
		);

		reconnect();
		await settle(90_000);

		expect(postedTexts()).toEqual(['second']);
	});

	it.each([502, 503, 504])('include one answered with a %s while the workspace restarts', async status => {
		const gatewayError = () => Promise.reject({ status, data: { error: 'unavailable' } });
		post.mockImplementation(gatewayError);
		get.mockImplementation(gatewayError);
		await sendMessage(ROOM_ID, 'hello', undefined, USER);

		reconnect();
		await settle(1000);

		expect(postedTexts()).toEqual(['hello']);
	});

	it.each([
		['accepted', accepted, ['first', 'second']],
		['lost', connectionLost, ['first']]
	])('stay in order when the keys become ready before the first one is %s', async (_, answer, expected) => {
		await failOffline('first', 'second');
		reconnect(() => new Promise((resolve, reject) => setTimeout(() => answer().then(resolve, reject), 6000)));
		await settle(500);

		store.dispatch(encryptionSet(true));
		await settle(5400);
		expect(postedTexts()).toEqual(['first']);

		await settle(20_000);
		expect(postedTexts()).toEqual(expected);
	});

	it('wait as long as the server asks even when the keys become ready meanwhile', async () => {
		await failOffline('hello');
		reconnect(rateLimited(30));
		await settle(1000);

		store.dispatch(encryptionSet(true));
		await settle(28_000);

		expect(postedTexts()).toEqual(['hello']);
	});

	it('stay in the queue when Resend is tapped while the server rate limits', async () => {
		await failOffline('hello');
		reconnect(rateLimited(30));
		await settle(10_000);
		await resendMessage(await storedMessage('hello'));

		post.mockImplementation(accepted);
		await settle(60_000);

		expect((await storedMessage('hello')).status).toBe(messagesStatus.SENT);
	});

	it('are sent in a Room that is not encrypted', async () => {
		await createRecord('subscriptions', { id: ROOM_ID, encrypted: false });
		await failOffline('hello');

		reconnect();
		await settle(1000);

		expect(postedTexts()).toEqual(['hello']);
	});

	it('include a manual Resend the app was closed during', async () => {
		await createRecord('messages', { id: 'old', msg: 'old', status: messagesStatus.ERROR });
		const { answer, accept } = hangingAnswer();
		post.mockImplementation(() => answer);
		const resending = resendMessage({ id: 'old' });
		await settle(100);

		const { status, resendOnReconnect } = await storedMessage('old');
		accept();
		await resending;
		expect({ status, resendOnReconnect }).toEqual({ status: messagesStatus.TEMP, resendOnReconnect: true });
	});

	it('keep their thread', async () => {
		await createRecord('messages', { id: 'parent', msg: 'parent', status: messagesStatus.SENT });
		loseConnection();
		await sendMessage(ROOM_ID, 'reply', 'parent', USER, true);

		reconnect();
		await settle(1000);

		expect(post).toHaveBeenCalledWith('chat.sendMessage', {
			message: expect.objectContaining({ msg: 'reply', tmid: 'parent', tshow: true })
		});
		const [threadCopy] = await db.get('thread_messages').query().fetch();
		expect(threadCopy.status).toBe(messagesStatus.SENT);
	});
});

describe('messages that stay as they are', () => {
	it('the server refused them', async () => {
		post.mockImplementation(refusedByServer);
		await sendMessage(ROOM_ID, 'refused', undefined, USER);

		reconnect();
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
		expect((await storedMessage('refused')).status).toBe(messagesStatus.ERROR);
	});

	it('the server rate limited a message sent while online', async () => {
		post.mockImplementation(rateLimited(30));
		await sendMessage(ROOM_ID, 'hello', undefined, USER);

		reconnect();
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
	});

	it('their automatic resend was used by a Resend that the server refused in the meantime', async () => {
		await failOffline('first', 'second');
		const { answer, accept } = hangingAnswer();
		reconnect(() => answer as Promise<unknown>);
		await settle(100);
		post.mockImplementation(refusedByServer);
		await resendMessage(await storedMessage('second'));
		accept();
		await settle(1000);

		expect(postedTexts()).toEqual(['first', 'second']);
	});

	it('they were deleted while being encrypted', async () => {
		await failOffline('hello');
		encryptMessage.mockImplementation(async message => {
			const stored = await storedMessage('hello');
			await db.write(() => stored.destroyPermanently());
			return message;
		});

		reconnect();
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
	});

	it('a reply was deleted from the Room while being encrypted', async () => {
		await createRecord('messages', { id: 'parent', msg: 'parent', status: messagesStatus.SENT });
		loseConnection();
		await sendMessage(ROOM_ID, 'reply', 'parent', USER, true);
		encryptMessage.mockImplementation(async message => {
			const stored = await storedMessage('reply');
			await db.write(() => stored.destroyPermanently());
			return message;
		});

		reconnect();
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
	});

	it('they failed before the app tracked the reason', async () => {
		await createRecord('messages', { id: 'old', msg: 'old', status: messagesStatus.ERROR });

		reconnect();
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
	});

	it('the app is only resumed', async () => {
		post.mockImplementation(connectionLost);
		await sendMessage(ROOM_ID, 'hello', undefined, USER);
		post.mockClear();

		store.dispatch({ type: APP_STATE.BACKGROUND });
		store.dispatch({ type: APP_STATE.FOREGROUND });
		await settle(10_000);

		expect(post).not.toHaveBeenCalled();
	});

	it('the server delivered them through the Room stream in the meantime', async () => {
		await failOffline('hello');
		const message = await storedMessage('hello');
		await db.write(() =>
			message.update(m => {
				m.status = messagesStatus.SENT;
			})
		);

		reconnect();
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
	});
});

describe('messages the server already has', () => {
	it('become sent when the server rejects the repeated id', async () => {
		await failOffline('lost answer');
		get.mockImplementation(accepted);

		reconnect(refusedByServer);
		await settle(1000);

		expect(get).toHaveBeenCalledWith('chat.getMessage', { msgId: (await storedMessage('lost answer')).id });
		expect((await storedMessage('lost answer')).status).toBe(messagesStatus.SENT);
	});

	it('become sent when the answer comes after the app gave up waiting', async () => {
		const { answer, accept } = hangingAnswer();
		post.mockImplementation(() => answer);
		sendMessage(ROOM_ID, 'slow', undefined, USER);
		await settle(61_000);
		expect((await storedMessage('slow')).status).toBe(messagesStatus.ERROR);

		accept();
		await settle(10);

		expect((await storedMessage('slow')).status).toBe(messagesStatus.SENT);
	});

	it('lose the error in the thread when a sync marks only the Room copy as sent', async () => {
		await createRecord('messages', { id: 'parent', msg: 'parent', status: messagesStatus.SENT });
		loseConnection();
		await sendMessage(ROOM_ID, 'reply', 'parent', USER);
		const roomCopy = await storedMessage('reply');
		await db.write(() =>
			roomCopy.update(m => {
				m.status = messagesStatus.SENT;
			})
		);

		reconnect();
		await settle(1000);

		const [threadCopy] = await db.get('thread_messages').query().fetch();
		expect(threadCopy.status).toBe(messagesStatus.SENT);
		expect(post).not.toHaveBeenCalled();
	});

	it('do not stop the others when their thread is loading while they are saved', async () => {
		await createRecord('messages', { id: 'parent', msg: 'parent', status: messagesStatus.SENT });
		loseConnection();
		await sendMessage(ROOM_ID, 'reply', 'parent', USER);
		await settle(1);
		await failOffline('after');
		const { id } = await storedMessage('reply');
		const updatedLater = new Date(Date.now() + 60_000);
		(getThreadMessages as jest.Mock).mockResolvedValue({
			messages: [{ _id: id, rid: ROOM_ID, tmid: 'parent', msg: 'reply', ts: 1, u: { _id: USER.id }, _updatedAt: updatedLater }],
			total: 1,
			threadParent: { _id: 'parent', rid: ROOM_ID, msg: 'parent', ts: 1, _updatedAt: updatedLater }
		});
		const threads = db.get('threads');
		const findThread = threads.find.bind(threads);
		let continueLoading: () => void = () => undefined;
		jest.spyOn(threads, 'find').mockImplementationOnce(async threadId => {
			await new Promise<void>(resolve => {
				continueLoading = resolve;
			});
			return findThread(threadId);
		});
		const loading = loadThreadMessages({ tmid: 'parent', rid: ROOM_ID });
		await settle(10);

		reconnect();
		await settle(100);
		continueLoading();
		await loading;
		await settle(1000);

		expect(postedTexts()).toEqual(['reply', 'after']);
		expect((await storedMessage('reply')).status).toBe(messagesStatus.SENT);
	});

	it('do not stop the others when the rooms sync brings one of them while it is being resent', async () => {
		await failOffline('first', 'second');
		const { id } = await storedMessage('first');
		(getRooms as jest.Mock).mockResolvedValue([{ remove: [] }, {}]);
		(mergeSubscriptionsRooms as jest.Mock).mockResolvedValue([
			{ _id: 'sub-id', rid: ROOM_ID, lastMessage: { _id: id, rid: ROOM_ID, msg: 'first', ts: new Date(), u: { _id: USER.id } } }
		]);
		jest.spyOn(db.localStorage, 'get').mockResolvedValue(undefined);
		let finishOtherWrite: () => void = () => undefined;
		const otherWrite = db.write(
			() =>
				new Promise<void>(resolve => {
					finishOtherWrite = resolve;
				})
		);

		reconnect();
		await settle(5);
		store.dispatch(roomsRequest({ allData: true }));
		await settle(50);
		finishOtherWrite();
		await otherWrite;
		await settle(1000);

		expect(postedTexts()).toEqual(['first', 'second']);
		expect((await storedMessage('first')).status).toBe(messagesStatus.SENT);
	});

	it('stay waiting when the workspace is switched before the app can ask for the message', async () => {
		await failOffline('lost answer');
		reconnect(() => {
			mockSdk.host = 'https://second.workspace';
			return refusedByServer();
		});
		await settle(1000);

		const message = await storedMessage('lost answer');
		expect(message.status).toBe(messagesStatus.ERROR);
		expect(message.resendOnReconnect).toBe(true);
	});

	it.each([
		['the connection is lost', connectionLost],
		['the server rate limits', rateLimited(30)]
	])('become sent later when %s while asking for the message', async (_, getAnswer) => {
		await failOffline('lost answer');
		get.mockImplementation(getAnswer);
		reconnect(refusedByServer);
		await settle(1000);

		get.mockImplementation(accepted);
		reconnect(refusedByServer);
		await settle(1000);

		expect((await storedMessage('lost answer')).status).toBe(messagesStatus.SENT);
	});

	it('are posted once when Resend is tapped during the automatic resend', async () => {
		await failOffline('hello');
		const { answer, accept } = hangingAnswer();

		reconnect(() => answer as Promise<unknown>);
		await settle(100);
		await resendMessage(await storedMessage('hello'));
		accept();
		await settle(1000);

		expect(postedTexts()).toEqual(['hello']);
	});

	it('are posted once when the app reconnects during a manual Resend', async () => {
		await failOffline('hello');
		post.mockReset();
		const { answer, accept } = hangingAnswer();
		post.mockImplementation(() => answer);
		const resending = resendMessage(await storedMessage('hello'));
		await settle();
		store.dispatch(connectSuccess());
		store.dispatch(loginSuccess(USER));
		await settle(6000);
		accept();
		await resending;
		await settle(1000);

		expect(postedTexts()).toEqual(['hello']);
	});
});

describe('leaving the workspace', () => {
	it.each([
		['logging out', () => store.dispatch(logout())],
		['switching workspace', () => store.dispatch(connectRequest())],
		['losing the connection', () => store.dispatch(disconnect())],
		['deleting the account', () => store.dispatch(deleteAccount())]
	])('stops the resend when %s', async (_, leave) => {
		await failOffline('first', 'second');
		reconnect();
		await settle(100);
		leave();
		await settle(10_000);

		expect(postedTexts()).toEqual(['first']);
	});

	it('sends nothing when the user logs out while the message is being encrypted', async () => {
		await failOffline('hello');
		let finishEncryption: () => void = () => undefined;
		encryptMessage.mockImplementation(
			message =>
				new Promise(resolve => {
					finishEncryption = () => resolve(message);
				})
		);
		reconnect();
		await settle(100);
		store.dispatch(logout());
		finishEncryption();
		await settle(100);

		expect(post).not.toHaveBeenCalled();
	});

	it.each([
		['still open', FIRST_WORKSPACE],
		['closed', null]
	])('never sends a message under the next user after a logout during encryption, with the connection %s', async (_, host) => {
		let finishEncryption: () => void = () => undefined;
		encryptMessage.mockImplementationOnce(
			message =>
				new Promise(resolve => {
					finishEncryption = () => resolve(message);
				})
		);
		const sending = sendMessage(ROOM_ID, 'hello', undefined, USER);
		await settle();
		store.dispatch(logout());
		mockSdk.host = host;
		finishEncryption();
		await sending;

		mockSdk.host = FIRST_WORKSPACE;
		store.dispatch(connectSuccess());
		store.dispatch(loginSuccess({ id: 'next-user-id', username: 'next', name: 'Next' }));
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
	});

	it.each(['sent', 'resent'])(
		'sends nothing to the next workspace while a message is being %s, and keeps it waiting',
		async kind => {
			await failOffline('hello');
			post.mockClear();
			let finishEncryption: () => void = () => undefined;
			encryptMessage.mockImplementation(
				message =>
					new Promise(resolve => {
						finishEncryption = () => resolve(message);
					})
			);
			const sending =
				kind === 'sent' ? sendMessage(ROOM_ID, 'new', undefined, USER) : resendMessage(await storedMessage('hello'));
			await settle();

			mockSdk.host = 'https://second.workspace';
			jest.replaceProperty(database, 'active', createWorkspaceDatabase());
			finishEncryption();
			await sending;

			const message = await storedMessage(kind === 'sent' ? 'new' : 'hello');
			expect(post).not.toHaveBeenCalled();
			expect(message.status).toBe(messagesStatus.ERROR);
			expect(message.resendOnReconnect).toBe(true);
		}
	);
});

describe('encrypted messages', () => {
	const encrypted = (message: object) => Promise.resolve({ ...message, t: E2E_MESSAGE_TYPE });

	it('are encrypted again and sent', async () => {
		encryptMessage.mockImplementation(encrypted);
		await failOffline('secret');

		reconnect();
		await settle(1000);

		expect(post).toHaveBeenCalledWith('chat.sendMessage', { message: expect.objectContaining({ t: E2E_MESSAGE_TYPE }) });
	});

	it('wait for the keys instead of going out as plain text', async () => {
		encryptMessage.mockImplementation(encrypted);
		await failOffline('secret');
		encryptMessage.mockImplementation(message => Promise.resolve(message));

		reconnect();
		await settle(1000);
		expect(post).not.toHaveBeenCalled();

		encryptMessage.mockImplementation(encrypted);
		store.dispatch(encryptionSet(true));
		await settle(1000);
		expect(post).toHaveBeenCalledTimes(1);
	});

	it('written offline before the keys were loaded are sent once the keys are ready', async () => {
		await createRecord('subscriptions', { id: ROOM_ID, encrypted: true });
		encryptMessage.mockResolvedValue(undefined);
		await failOffline('secret');
		encryptMessage.mockImplementation(message => Promise.resolve(message));

		reconnect();
		await settle(1000);
		expect(post).not.toHaveBeenCalled();

		encryptMessage.mockImplementation(encrypted);
		store.dispatch(encryptionSet(true));
		await settle(1000);
		expect(post).toHaveBeenCalledTimes(1);
	});

	it.each([
		['the Room is removed', (room: any) => room.destroyPermanently()],
		['the Room stops being encrypted', (room: any) => room.update((r: any) => (r.encrypted = false))]
	])('written before the keys were loaded never go out as plain text when %s', async (_, change) => {
		await createRecord('subscriptions', { id: ROOM_ID, encrypted: true });
		encryptMessage.mockResolvedValue(undefined);
		await failOffline('secret');
		encryptMessage.mockImplementation(message => Promise.resolve(message));
		const room = await db.get('subscriptions').find(ROOM_ID);
		await db.write(() => change(room));

		reconnect();
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
	});

	it('left as sending when the app was closed show the error while they wait for the keys', async () => {
		await createRecord('messages', {
			id: 'left',
			msg: 'left',
			t: E2E_MESSAGE_TYPE,
			status: messagesStatus.TEMP,
			resend_on_reconnect: true
		});

		reconnect();
		await settle(1000);

		const { status, resendOnReconnect } = await storedMessage('left');
		expect({ status, resendOnReconnect }).toEqual({ status: messagesStatus.ERROR, resendOnReconnect: true });
	});

	it('keep their automatic resend when the keys become ready while the app is offline', async () => {
		encryptMessage.mockImplementation(encrypted);
		await failOffline('secret');
		post.mockClear();

		store.dispatch(encryptionSet(true));
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
	});

	it('are sent once the keys are ready after Resend was tapped offline without them', async () => {
		encryptMessage.mockResolvedValue(undefined);
		await sendMessage(ROOM_ID, 'secret', undefined, USER);
		loseConnection();
		await resendMessage(await storedMessage('secret'));
		encryptMessage.mockImplementation(encrypted);

		reconnect();
		await settle(1000);

		expect(postedTexts()).toEqual(['secret']);
	});

	it('stay in the queue when the login finishes while Resend is preparing them', async () => {
		encryptMessage.mockResolvedValue(undefined);
		await sendMessage(ROOM_ID, 'secret', undefined, USER);
		loseConnection();
		let finishEncryption: () => void = () => undefined;
		encryptMessage.mockImplementation(
			() =>
				new Promise(resolve => {
					finishEncryption = () => resolve(undefined);
				})
		);
		const resending = resendMessage(await storedMessage('secret'));
		await settle(1);
		reconnect();
		finishEncryption();
		await resending;

		expect((await storedMessage('secret')).resendOnReconnect).toBe(true);
	});

	it('are left alone when the user has no key for the Room', async () => {
		encryptMessage.mockResolvedValue(undefined);
		await sendMessage(ROOM_ID, 'secret', undefined, USER);
		encryptMessage.mockImplementation(encrypted);

		reconnect();
		await settle(1000);

		expect(post).not.toHaveBeenCalled();
	});
});
