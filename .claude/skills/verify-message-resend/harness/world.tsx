import fs from 'fs';
import path from 'path';
import { createRef } from 'react';
import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { render } from '@testing-library/react-native';
import { applyMiddleware, combineReducers, createStore, type Store } from 'redux';
import createSagaMiddleware, { type Task } from 'redux-saga';

import { connectRequest, connectSuccess, disconnect } from '~/actions/connect';
import { encryptionSet } from '~/actions/encryption';
import { loginRequest, loginSuccess, logout } from '~/actions/login';
import MessageErrorActions, { type IMessageErrorActions } from '~/containers/MessageErrorActions';
import { E2E_MESSAGE_TYPE } from '~/lib/constants/keys';
import { messagesStatus } from '~/lib/constants/messagesStatus';
import database from '~/lib/database';
import Message from '~/lib/database/model/Message';
import Subscription from '~/lib/database/model/Subscription';
import Thread from '~/lib/database/model/Thread';
import ThreadMessage from '~/lib/database/model/ThreadMessage';
import appSchema from '~/lib/database/schema/app';
import { Encryption } from '~/lib/encryption';
import { resendMessage, sendMessage } from '~/lib/methods/sendMessage';
import sdk from '~/lib/services/sdk';
import { initStore } from '~/lib/store/auxStore';
import connectReducer from '~/reducers/connect';
import loginReducer from '~/reducers/login';
import resendMessagesSaga from '~/sagas/resendMessages';

jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: { host: null, currentLogin: null, post: jest.fn(), get: jest.fn() }
}));
jest.mock('~/lib/services/restApi', () => {
	const get = (endpoint: string, params: object) => jest.requireMock('~/lib/services/sdk').default.get(endpoint, params);
	return {
		getSingleMessage: (msgId: string) => get('chat.getMessage', { msgId }),
		getThreadMessages: (params: object) => get('chat.getThreadMessages', params)
	};
});
jest.mock('~/lib/encryption', () => ({
	Encryption: { encryptMessage: jest.fn(), decryptMessages: (messages: unknown[]) => Promise.resolve(messages) }
}));
jest.mock('~/lib/methods/helpers/log', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('~/containers/ActionSheet/Provider', () => ({
	useActionSheet: () => ({ showActionSheet: jest.requireMock('~/lib/methods/helpers/log').showActionSheet })
}));

export const ROOM = 'room-id';
export const PARENT = 'parent';
export const AUTHOR = { id: 'author-id', username: 'author', name: 'Author' };
export const NEXT_USER = { id: 'next-id', username: 'next', name: 'Next' };
export const WORKSPACE = 'https://first.workspace';

logger.silence();

const statusNames: Record<number, string> = {
	[messagesStatus.TEMP]: 'temp',
	[messagesStatus.ERROR]: 'error',
	[messagesStatus.SENT]: 'sent'
};

interface IRequest {
	text: string;
	messageId: string;
	user: string | undefined;
	isPlain: boolean;
	isConfirmation: boolean;
	resolve: (answer: unknown) => void;
	reject: (error: unknown) => void;
}

type Table = 'messages' | 'thread_messages';

const DATABASE_TURNS = 12;

export const settle = async (milliseconds = 0) => {
	for (let turn = 0; turn < DATABASE_TURNS; turn += 1) {
		await jest.advanceTimersByTimeAsync(0);
		await new Promise(resolve => setImmediate(resolve));
	}
	if (milliseconds > 0) {
		await jest.advanceTimersByTimeAsync(milliseconds);
		await settle();
	}
};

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

export const createWorld = () => {
	const mockSdk = sdk as unknown as { host: string | null; currentLogin: object | null; post: jest.Mock; get: jest.Mock };
	const encryptMessage = Encryption.encryptMessage as jest.Mock;
	const requests: IRequest[] = [];
	const posts: IRequest[] = [];
	const silentRequests: IRequest[] = [];
	const observations: object[] = [];
	const heldEncryptions: (() => void)[] = [];
	const room = { encrypted: false, hasKey: true };
	let isEncryptionHeld = false;

	const db = createWorkspaceDatabase();
	jest.replaceProperty(database, 'active', db);

	const sagaMiddleware = createSagaMiddleware();
	const store: Store = createStore(
		combineReducers({
			login: loginReducer as any,
			meteor: connectReducer as any,
			settings: () => ({ E2E_Enable: true }),
			server: () => ({ version: '8.0.0' })
		}),
		applyMiddleware(sagaMiddleware)
	);
	initStore(store);
	const task: Task = sagaMiddleware.run(resendMessagesSaga);

	const ask = (request: Pick<IRequest, 'text' | 'messageId' | 'isPlain' | 'isConfirmation'>) =>
		new Promise((resolve, reject) => {
			const asked: IRequest = { ...request, user: store.getState().login.user?.id, resolve, reject };
			requests.push(asked);
			if (!request.isConfirmation) {
				posts.push(asked);
			}
		});

	mockSdk.post.mockReset();
	mockSdk.post.mockImplementation((_, { message }) =>
		ask({ text: message.msg, messageId: message._id, isPlain: message.t !== E2E_MESSAGE_TYPE, isConfirmation: false })
	);
	mockSdk.get.mockReset();
	mockSdk.get.mockImplementation((_, { msgId }) => ask({ text: '', messageId: msgId, isPlain: false, isConfirmation: true }));
	encryptMessage.mockReset();
	encryptMessage.mockImplementation(async message => {
		if (isEncryptionHeld) {
			await new Promise<void>(resolve => {
				heldEncryptions.push(resolve);
			});
		}
		if (!room.encrypted) {
			return message;
		}
		return room.hasKey ? { ...message, t: E2E_MESSAGE_TYPE } : undefined;
	});

	const showActionSheet = jest.fn();
	jest.requireMock('~/lib/methods/helpers/log').showActionSheet = showActionSheet;
	const errorActions = createRef<IMessageErrorActions>();

	const findRow = async (table: Table | 'subscriptions', id: string): Promise<any> => {
		try {
			return await db.get(table).find(id);
		} catch {
			return null;
		}
	};

	const createRow = (table: Table | 'subscriptions', raw: Record<string, unknown>) =>
		db.write(async () => {
			const collection = db.get(table);
			await collection.create((record: any) => {
				record._raw = sanitizedRaw(
					{ rid: ROOM, subscription_id: ROOM, ts: 0, u: JSON.stringify({ _id: AUTHOR.id }), ...raw } as any,
					collection.schema
				);
			});
		});

	const updateRow = async (table: Table | 'subscriptions', id: string, change: (row: any) => void) => {
		const row = await findRow(table, id);
		await db.write(() => row.update(change));
	};

	const nextRequest = (text?: string) => {
		const index = requests.findIndex(request => !text || request.text === text);
		if (index < 0) {
			throw new Error(`no request${text ? ` for "${text}"` : ''} is waiting for an answer`);
		}
		return requests.splice(index, 1)[0];
	};

	const world = {
		db,
		store,
		room,
		requests,
		observations,
		settle,
		findRow,
		createRow,
		updateRow,
		login: (user = AUTHOR) => {
			mockSdk.host = WORKSPACE;
			mockSdk.currentLogin = { userId: user.id };
			store.dispatch(connectRequest());
			store.dispatch(connectSuccess());
			store.dispatch(loginRequest({ resume: 'token' }));
			store.dispatch(loginSuccess(user));
			return settle();
		},
		loseConnection: () => {
			store.dispatch(disconnect());
			return settle();
		},
		logout: () => {
			store.dispatch(logout());
			return settle();
		},
		closeHost: () => {
			mockSdk.host = null;
			mockSdk.currentLogin = null;
		},
		wipeDatabase: async () => {
			await db.write(() => db.unsafeResetDatabase());
		},
		keysReady: () => {
			room.hasKey = true;
			store.dispatch(encryptionSet(true));
			return settle();
		},
		holdEncryption: () => {
			isEncryptionHeld = true;
		},
		finishEncryption: async () => {
			isEncryptionHeld = false;
			heldEncryptions.splice(0).forEach(finish => finish());
			await settle();
		},
		type: async (text: string, tmid?: string) => {
			sendMessage(ROOM, text, tmid, AUTHOR);
			await settle(1);
		},
		tapResend: async (id: string) => {
			resendMessage({ id });
			await settle();
		},
		tapDelete: async (table: Table, id: string, tmid?: string) => {
			const view = render(<MessageErrorActions ref={errorActions} tmid={tmid} />);
			errorActions.current!.showMessageErrorActions(await findRow(table, id));
			const [[{ options }]] = showActionSheet.mock.calls.slice(-1);
			options.find(({ icon }: { icon: string }) => icon === 'delete').onPress();
			await settle();
			view.unmount();
		},
		serverAccepts: async (text?: string) => {
			const request = nextRequest(text);
			request.resolve({ success: true, message: {} });
			await settle();
		},
		serverRefuses: async () => {
			nextRequest().reject({ status: 400, data: { success: false, error: 'refused' } });
			await settle();
		},
		serverRateLimits: async (seconds = 30) => {
			nextRequest().reject({ status: 429, data: { error: `You must wait ${seconds} seconds before trying.` } });
			await settle();
		},
		requestFails: async (text?: string) => {
			nextRequest(text).reject(new TypeError('Network request failed'));
			await settle();
		},
		requestStaysSilent: () => {
			silentRequests.push(nextRequest());
		},
		message: async (text: string) => {
			const messages = await db.get('messages').query().fetch();
			return messages.find(({ msg }) => msg === text)!;
		},
		copies: async (id: string) => {
			const roomCopy = await findRow('messages', id);
			const threadCopy = await findRow('thread_messages', id);
			return {
				room: roomCopy ? statusNames[roomCopy.status] : 'absent',
				thread: threadCopy ? statusNames[threadCopy.status] : 'absent',
				flag: !!roomCopy?.resendOnReconnect
			};
		},
		postedTexts: () => posts.map(({ text }) => text),
		posts,
		clearPosts: () => {
			posts.length = 0;
		},
		observe: (state: object, action?: string, params?: unknown[]) => {
			observations.push({ ...(action && { action }), ...(params && { params }), state });
		},
		record: (name: string) => {
			const directory = process.env.VERIFY_TRACE_DIR;
			if (directory) {
				fs.writeFileSync(path.join(directory, `${name}.jsonl`), `${observations.map(line => JSON.stringify(line)).join('\n')}\n`);
			}
		},
		stop: async () => {
			task.cancel();
			isEncryptionHeld = false;
			heldEncryptions.splice(0).forEach(finish => finish());
			await settle();
			requests.push(...silentRequests);
			while (requests.length) {
				requests.shift()!.reject(new TypeError('the test ended'));
				await settle();
			}
		}
	};
	return world;
};

export type World = ReturnType<typeof createWorld>;
