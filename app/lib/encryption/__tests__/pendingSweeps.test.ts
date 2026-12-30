import EJSON from 'ejson';
import { aesGcmDecrypt, rsaDecrypt, rsaImportKey, type JWK } from '@rocket.chat/mobile-crypto';
import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';

import { type TMessageModel } from '~/definitions/IMessage';
import { type ISubscription, type TSubscriptionModel } from '~/definitions/ISubscription';
import { E2E_MESSAGE_TYPE, E2E_STATUS } from '../../constants/keys';
import database from '../../database';
import Message from '../../database/model/Message';
import Subscription from '../../database/model/Subscription';
import Thread from '../../database/model/Thread';
import ThreadMessage from '../../database/model/ThreadMessage';
import appSchema from '../../database/schema/app';
import encryption from '../encryption';
import { bufferToB64, bufferToB64URI } from '../utils';

jest.unmock('../encryption');
jest.mock('@rocket.chat/mobile-crypto', () => ({ aesGcmDecrypt: jest.fn(), rsaDecrypt: jest.fn(), rsaImportKey: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('../../database', () => ({ active: null }));
jest.mock('../../methods/getSingleMessage', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../methods/userPreferences', () => ({ __esModule: true, default: { setString: jest.fn() } }));
jest.mock('../../services/restApi', () => ({ e2eRequestRoomKey: jest.fn(() => Promise.resolve()) }));
jest.mock('../../store/auxStore', () => ({
	store: { getState: () => ({ server: { server: 'https://open.rocket.chat', version: '8.4.0' } }) }
}));

const keyId = 'current';
const roomKey = keyId + bufferToB64(new Uint8Array(256).fill(1).buffer);
const exportedKey = EJSON.stringify({ k: bufferToB64URI(new Uint8Array(32).fill(1).buffer), alg: 'A256GCM' });
const plaintext = (ciphertext: string) => Buffer.from(EJSON.stringify({ text: `Decrypted ${ciphertext}` })).toString('base64');

const encryptedContent = (ciphertext: string, kid = keyId) => ({
	kid,
	algorithm: 'rc.v2.aes-sha2' as const,
	ciphertext,
	iv: 'AAAAAAAAAAAAAAAA'
});

const encryptedLastMessage = (rid: string, id: string, kid = keyId) =>
	({
		_id: id,
		rid,
		t: E2E_MESSAGE_TYPE,
		e2e: E2E_STATUS.PENDING,
		msg: '',
		content: encryptedContent(id, kid),
		_updatedAt: new Date(100).toISOString()
	}) as unknown as ISubscription['lastMessage'];

let db: Database;

const createRoom = async (rid: string, { hasKey }: { hasKey: boolean }) => {
	await db.write(async () => {
		await db.get<TSubscriptionModel>('subscriptions').create(row => {
			row._raw.id = rid;
			row.rid = rid;
			row.encrypted = true;
			row.e2eKeyId = keyId;
			if (hasKey) {
				row.E2EKey = roomKey;
			}
			row.lastMessage = encryptedLastMessage(rid, `last-${rid}`);
		});
		await db.get<TMessageModel>('messages').create(row => {
			row._raw.id = `message-${rid}`;
			row.subscription!.id = rid;
			row.t = E2E_MESSAGE_TYPE;
			row.msg = '';
			row.content = encryptedContent(`message-${rid}`);
			row.e2e = E2E_STATUS.PENDING;
			row._updatedAt = new Date(100);
		});
	});
};

const findRoom = (rid: string) => db.get<TSubscriptionModel>('subscriptions').find(rid);
const findMessage = (rid: string) => db.get<TMessageModel>('messages').find(`message-${rid}`);

const expectEncrypted = async (rid: string) => {
	expect((await findRoom(rid)).lastMessage?.e2e).toBe(E2E_STATUS.PENDING);
	expect((await findMessage(rid)).e2e).toBe(E2E_STATUS.PENDING);
};

const expectDecrypted = async (rid: string) => {
	expect((await findRoom(rid)).lastMessage).toMatchObject({ e2e: E2E_STATUS.DONE, msg: `Decrypted last-${rid}` });
	expect(await findMessage(rid)).toMatchObject({ e2e: E2E_STATUS.DONE, msg: `Decrypted message-${rid}` });
};

const sweep = async () => {
	await encryption.decryptPendingSubscriptions();
	await encryption.decryptPendingMessages();
};

const persistKeys = () => encryption.persistKeys('https://open.rocket.chat', {} as JWK, '{}');

const unlock = async () => {
	const subscriptions = jest.spyOn(encryption, 'decryptPendingSubscriptions');
	const messages = jest.spyOn(encryption, 'decryptPendingMessages');
	await persistKeys();
	encryption.initialize('test-user');
	await Promise.all([subscriptions.mock.results[0].value, messages.mock.results[0].value]);
	subscriptions.mockRestore();
	messages.mockRestore();
};

const delayDecrypt = () => {
	let finish!: () => void;
	const started = new Promise<void>(notifyStarted => {
		jest.mocked(aesGcmDecrypt).mockImplementationOnce(
			ciphertext =>
				new Promise(resolve => {
					finish = () => resolve(plaintext(ciphertext));
					notifyStarted();
				})
		);
	});
	return { started, finish: () => finish() };
};

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(rsaImportKey).mockResolvedValue('private-key');
	jest.mocked(rsaDecrypt).mockResolvedValue(exportedKey);
	jest.mocked(aesGcmDecrypt).mockImplementation(async ciphertext => plaintext(ciphertext));
	const adapter = new LokiJSAdapter({
		schema: appSchema,
		useWebWorker: false,
		useIncrementalIndexedDB: false,
		extraLokiOptions: { autosave: false }
	});
	db = new Database({ adapter, modelClasses: [Subscription, Message, Thread, ThreadMessage] });
	Object.assign(database, { active: db });
});

afterEach(() => {
	encryption.stop();
	jest.restoreAllMocks();
});

it('does not touch the database while there is no private key', async () => {
	await createRoom('room', { hasKey: true });
	const get = jest.spyOn(db, 'get');
	const write = jest.spyOn(db, 'write');

	await sweep();

	expect(get).not.toHaveBeenCalled();
	expect(write).not.toHaveBeenCalled();
});

it('decrypts every pending last message and message once unlocked', async () => {
	await createRoom('first', { hasKey: true });
	await createRoom('second', { hasKey: true });
	await sweep();
	await expectEncrypted('first');
	await expectEncrypted('second');

	await unlock();

	await expectDecrypted('first');
	await expectDecrypted('second');
});

it('writes only the rooms it could decrypt', async () => {
	await createRoom('keyed', { hasKey: true });
	await createRoom('keyless', { hasKey: false });
	const keyless = await findRoom('keyless');
	const changed = jest.fn();
	keyless.observe().subscribe(changed);

	await unlock();

	await expectDecrypted('keyed');
	await expectEncrypted('keyless');
	expect(changed).toHaveBeenCalledTimes(1);
});

it('does not write when no room can be decrypted', async () => {
	await createRoom('keyless', { hasKey: false });
	await unlock();
	const write = jest.spyOn(db, 'write');

	await sweep();

	expect(write).not.toHaveBeenCalled();
});

it('decrypts a keyless room when its room key arrives', async () => {
	await createRoom('late', { hasKey: false });
	await unlock();
	await expectEncrypted('late');

	const room = await findRoom('late');
	await db.write(async () => {
		await room.update(row => {
			row.E2EKey = roomKey;
		});
	});
	await sweep();

	await expectDecrypted('late');
});

it('decrypts an encrypted last message that arrives while unlocked', async () => {
	await createRoom('room', { hasKey: true });
	await unlock();

	const room = await findRoom('room');
	await db.write(async () => {
		await room.update(row => {
			row.lastMessage = encryptedLastMessage('room', 'newer');
		});
	});
	await sweep();

	expect(room.lastMessage).toMatchObject({ e2e: E2E_STATUS.DONE, msg: 'Decrypted newer' });
});

it('keeps a newer last message that arrives during a sweep', async () => {
	await createRoom('undecryptable', { hasKey: true });
	await createRoom('keyed', { hasKey: true });
	const room = await findRoom('undecryptable');
	await db.write(async () => {
		await room.update(row => {
			row.lastMessage = encryptedLastMessage('undecryptable', 'lost', 'lost-key');
		});
	});
	await persistKeys();
	const delayed = delayDecrypt();
	encryption.readyPromise.resolve();
	await encryption.readyPromise;
	const pending = encryption.decryptPendingSubscriptions();
	await delayed.started;

	await db.write(async () => {
		await room.update(row => {
			row.lastMessage = encryptedLastMessage('undecryptable', 'newer');
		});
	});
	delayed.finish();
	await pending;

	expect(room.lastMessage?._id).toBe('newer');
});

const replaceLastMessage = async (room: TSubscriptionModel, id: string) => {
	await room.update(row => {
		row.lastMessage = encryptedLastMessage(room.rid, id);
	});
};

const holdWriter = (work: () => Promise<void>) => {
	let release!: () => void;
	const gate = new Promise<void>(resolve => {
		release = resolve;
	});
	const done = db.write(async () => {
		await gate;
		await work();
	});
	return { release, done };
};

const settle = () => new Promise(resolve => setTimeout(resolve, 50));

it('does not put back an intermediate last message of a keyless room over a newer one', async () => {
	await createRoom('keyless', { hasKey: true });
	const room = await findRoom('keyless');
	await persistKeys();
	encryption.readyPromise.resolve();
	await encryption.readyPromise;
	let failImport!: () => void;
	const importStarted = new Promise<void>(started => {
		jest.mocked(rsaDecrypt).mockImplementationOnce(
			() =>
				new Promise((_resolve, reject) => {
					failImport = () => reject(new Error('no room key'));
					started();
				})
		);
	});
	const pending = encryption.decryptPendingSubscriptions();
	await importStarted;
	await db.write(() => replaceLastMessage(room, 'second'));
	const writer = holdWriter(() => replaceLastMessage(room, 'third'));

	failImport();
	await settle();
	writer.release();
	await Promise.all([writer.done, pending]);

	expect(room.lastMessage?._id).toBe('third');
});

it('does not put a decrypted last message over a newer one', async () => {
	await createRoom('keyed', { hasKey: true });
	const room = await findRoom('keyed');
	await persistKeys();
	encryption.readyPromise.resolve();
	await encryption.readyPromise;
	const delayed = delayDecrypt();
	const pending = encryption.decryptPendingSubscriptions();
	await delayed.started;
	await db.write(() => replaceLastMessage(room, 'newer'));

	delayed.finish();
	await pending;

	expect(room.lastMessage?._id).toBe('newer');
});

it('writes nothing when E2E stops during a sweep', async () => {
	await createRoom('room', { hasKey: true });
	await persistKeys();
	const delayed = delayDecrypt();
	encryption.readyPromise.resolve();
	await encryption.readyPromise;
	const write = jest.spyOn(db, 'write');
	const pending = encryption.decryptPendingSubscriptions();
	await delayed.started;

	encryption.stop();
	delayed.finish();
	await pending;

	expect(write).not.toHaveBeenCalled();
});
