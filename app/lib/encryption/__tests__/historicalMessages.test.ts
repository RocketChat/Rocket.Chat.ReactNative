import EJSON from 'ejson';
import { aesGcmDecrypt, rsaDecrypt } from '@rocket.chat/mobile-crypto';
import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';

import { type IMessage, type TMessageModel } from '~/definitions/IMessage';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { E2E_MESSAGE_TYPE, E2E_STATUS } from '~/lib/constants/keys';
import database from '~/lib/database';
import Message from '~/lib/database/model/Message';
import Thread from '~/lib/database/model/Thread';
import ThreadMessage from '~/lib/database/model/ThreadMessage';
import appSchema from '~/lib/database/schema/app';
import { getMessageById } from '~/lib/database/services/Message';
import getSingleMessage from '~/lib/methods/getSingleMessage';
import encryption from '../encryption';
import EncryptionRoom from '../room';
import { bufferToB64, bufferToB64URI, bufferToHex } from '../utils';

jest.unmock('../encryption');
jest.mock('@rocket.chat/mobile-crypto', () => ({ aesGcmDecrypt: jest.fn(), rsaDecrypt: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('~/lib/database', () => ({ active: null }));
jest.mock('../../database/services/Subscription', () => ({}));
jest.mock('~/lib/database/services/Message', () => ({ getMessageById: jest.fn() }));
jest.mock('~/lib/methods/getSingleMessage', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../methods/userPreferences', () => ({}));
jest.mock('../../services/restApi', () => ({}));
jest.mock('../../store/auxStore', () => ({
	store: { getState: () => ({ server: { server: 'https://open.rocket.chat', version: '8.4.0' } }) }
}));

const historicalKeyId = 'historical';
const wrappedKey = (byte: number) => bufferToB64(new Uint8Array(256).fill(byte).buffer);
const keyBytes = (byte: number) => new Uint8Array(32).fill(byte).buffer;
const exportedKey = (byte: number) => EJSON.stringify({ k: bufferToB64URI(keyBytes(byte)), alg: 'A256GCM' });
const retainedKeys = (byte: number) => [
	{ e2eKeyId: historicalKeyId, E2EKey: historicalKeyId + wrappedKey(byte), ts: new Date(0) }
];

const createRoom = (roomId = 'room-one', byte = 1) => {
	const room = new EncryptionRoom(roomId, 'test-user', encryption);
	room.ready = true;
	room.keyID = 'current';
	room.subscription = { oldRoomKeys: retainedKeys(byte) } as TSubscriptionModel;
	encryption.roomInstances[roomId] = room;
	return room;
};

const historicalMessage = (room: EncryptionRoom, id: string, kid = historicalKeyId) =>
	({
		_id: id,
		t: E2E_MESSAGE_TYPE,
		rid: room.roomId,
		msg: '',
		content: { kid, algorithm: 'rc.v2.aes-sha2', ciphertext: id, iv: 'AAAAAAAAAAAAAAAA' }
	}) as IMessage;

const delayKeyImport = () => {
	let finishImport!: (key: string) => void;
	jest.mocked(rsaDecrypt).mockImplementationOnce(
		() =>
			new Promise(resolve => {
				finishImport = resolve;
			})
	);
	return (byte: number) => finishImport(exportedKey(byte));
};

const storePendingMessage = async (room: EncryptionRoom, message: IMessage) => {
	const adapter = new LokiJSAdapter({ schema: appSchema, useWebWorker: false, useIncrementalIndexedDB: false });
	const db = new Database({ adapter, modelClasses: [Message, Thread, ThreadMessage] });
	Object.assign(database, { active: db });
	room.sessionKeyExportedString = exportedKey(3);
	room.algorithm = 'A256GCM';
	room.roomKey = keyBytes(3);
	const record = await db.write(() =>
		db.get<TMessageModel>('messages').create(row => {
			row.subscription!.id = room.roomId;
			row.t = message.t;
			row.msg = message.msg;
			row.content = message.content;
			row.e2e = E2E_STATUS.PENDING;
			row._updatedAt = new Date(100);
		})
	);
	return { db, record };
};

const waitForKeyImport = async () => {
	await new Promise(resolve => setImmediate(resolve));
	expect(rsaDecrypt).toHaveBeenCalledTimes(1);
};

beforeEach(() => {
	jest.resetAllMocks();
	encryption.privateKey = 'synthetic-private-key';
	jest.mocked(rsaDecrypt).mockResolvedValue(exportedKey(1));
	jest
		.mocked(aesGcmDecrypt)
		.mockImplementation((ciphertext, key) =>
			Promise.resolve(
				Buffer.from(EJSON.stringify({ text: `Decrypted ${ciphertext} with key ${key.slice(0, 2)}` })).toString('base64')
			)
		);
});

afterEach(() => {
	encryption.stop();
});

it('shares a concurrent import and imports again on a later Room History load', async () => {
	const room = createRoom();
	const messages = [historicalMessage(room, 'first'), historicalMessage(room, 'second')];

	for (let load = 1; load <= 2; load += 1) {
		const decrypted = await Promise.all(messages.map(message => room.decrypt(message)));
		expect(decrypted.map(message => message.msg)).toEqual(['Decrypted first with key 01', 'Decrypted second with key 01']);
		expect(rsaDecrypt).toHaveBeenCalledTimes(load);
	}
});

it('does not share imports between Rooms with the same historical key ID', async () => {
	const firstRoom = createRoom('room-one', 1);
	const secondRoom = createRoom('room-two', 2);
	jest.mocked(rsaDecrypt).mockImplementation(ciphertext => Promise.resolve(exportedKey(ciphertext === wrappedKey(1) ? 1 : 2)));

	const decrypted = await Promise.all([
		firstRoom.decrypt(historicalMessage(firstRoom, 'first')),
		secondRoom.decrypt(historicalMessage(secondRoom, 'second'))
	]);

	expect(decrypted.map(message => message.msg)).toEqual(['Decrypted first with key 01', 'Decrypted second with key 02']);
});

it('leaves historical Messages encrypted when a shared import fails and lets a later load retry', async () => {
	const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
	try {
		const room = createRoom();
		const messages = [historicalMessage(room, 'first'), historicalMessage(room, 'second')];
		jest.mocked(rsaDecrypt).mockRejectedValueOnce(new Error('import failed'));

		expect(await Promise.all(messages.map(message => room.decrypt(message)))).toEqual(messages);
		expect((await room.decrypt(messages[0])).msg).toBe('Decrypted first with key 01');
	} finally {
		consoleError.mockRestore();
	}
});

it('returns null when stored historical key data cannot be searched', async () => {
	const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
	try {
		const room = createRoom();
		Object.assign(room.subscription!, { oldRoomKeys: [null] });

		expect(await room.decryptContent(historicalMessage(room, 'first').content)).toBeNull();
	} finally {
		consoleError.mockRestore();
	}
});

it('drops an import across logout and keeps it out of a new session using the same key handle', async () => {
	const room = createRoom();
	const message = historicalMessage(room, 'first');
	const completeOldImport = delayKeyImport();
	const pending = room.decrypt(message);

	encryption.stop();
	encryption.privateKey = 'synthetic-private-key';
	const reopenedRoom = createRoom();
	completeOldImport(2);

	expect(await pending).toBe(message);
	expect(await room.decrypt(message)).toBe(message);
	expect((await reopenedRoom.decrypt(message)).msg).toBe('Decrypted first with key 01');
});

it('drops historical plaintext that finishes decrypting after E2E Encryption locks', async () => {
	const room = createRoom();
	const message = historicalMessage(room, 'first');
	let completeDecrypt!: (plaintext: string) => void;
	let notifyDecryptStarted!: () => void;
	const decryptStarted = new Promise<void>(resolve => {
		notifyDecryptStarted = resolve;
	});
	jest.mocked(aesGcmDecrypt).mockImplementationOnce(
		() =>
			new Promise(resolve => {
				completeDecrypt = resolve;
				notifyDecryptStarted();
			})
	);
	const pending = room.decrypt(message);

	await decryptStarted;
	encryption.stop();
	completeDecrypt(Buffer.from(EJSON.stringify({ text: 'Decrypted first' })).toString('base64'));

	expect(await pending).toBe(message);
});

it('uses replacement wrapped key material during rotation and discards an outstanding older import', async () => {
	const room = createRoom();
	const message = historicalMessage(room, 'first');
	const completeOldImport = delayKeyImport();
	const pending = room.decrypt(message);

	room.keyID = 'rotated';
	room.subscription = { oldRoomKeys: retainedKeys(2) } as TSubscriptionModel;
	jest.mocked(rsaDecrypt).mockResolvedValueOnce(exportedKey(2));
	const replacement = room.decrypt(message);
	completeOldImport(1);

	expect(await pending).toBe(message);
	expect((await replacement).msg).toBe('Decrypted first with key 02');
	expect(aesGcmDecrypt).toHaveBeenCalledTimes(1);
	expect(aesGcmDecrypt).toHaveBeenCalledWith('first', bufferToHex(keyBytes(2)), '000000000000000000000000');
});

it('drops an outstanding historical key import when losing access to its Room', async () => {
	const room = createRoom();
	const message = historicalMessage(room, 'first');
	const completeImport = delayKeyImport();
	const pending = room.decrypt(message);

	encryption.stopRoom(room.roomId);
	completeImport(1);

	expect(await pending).toBe(message);
	expect(await room.decrypt(message)).toBe(message);
});

it('cancels historical imports on Room instances removed from the handshake cache', async () => {
	const room = createRoom();
	const message = historicalMessage(room, 'first');
	encryption.deleteRoomInstance(room.roomId);
	expect((await room.decrypt(message)).msg).toBe('Decrypted first with key 01');

	const completeImport = delayKeyImport();
	const pending = room.decrypt(message);
	const replacement = createRoom();
	encryption.stopRoom(room.roomId);
	const reopenedRoom = createRoom();
	completeImport(1);

	expect(await pending).toBe(message);
	expect(await replacement.decrypt(message)).toBe(message);
	expect((await reopenedRoom.decrypt(message)).msg).toBe('Decrypted first with key 01');
});

it.each(['resolves', 'rejects'])(
	'keeps the Message encrypted when the quote lookup %s after Room access stops',
	async outcome => {
		const room = createRoom();
		const message = historicalMessage(room, 'with-quote');
		const plaintext = 'See https://open.rocket.chat/channel/general?msg=quoted-message';
		const quotedMessage: IMessage = {
			...historicalMessage(room, 'quoted-message'),
			e2e: E2E_STATUS.DONE,
			msg: 'Quoted text',
			u: { _id: 'test-user', username: 'tester' },
			ts: new Date(0),
			_updatedAt: new Date(0)
		};
		jest.mocked(aesGcmDecrypt).mockResolvedValueOnce(Buffer.from(EJSON.stringify({ text: plaintext })).toString('base64'));
		jest.mocked(getMessageById).mockResolvedValueOnce(null);
		let finishLookup!: (error?: Error) => void;
		const lookupStarted = new Promise<void>(started => {
			jest.mocked(getSingleMessage).mockImplementationOnce(
				() =>
					new Promise((resolve, reject) => {
						finishLookup = error => (error ? reject(error) : resolve(quotedMessage));
						started();
					})
			);
		});
		const pending = room.decrypt(message);

		await lookupStarted;
		encryption.stopRoom(room.roomId);
		finishLookup(outcome === 'rejects' ? new Error('Quote lookup failed') : undefined);

		expect(await pending).toBe(message);
	}
);

it('keeps plaintext saved by a newer sweep when an older key import is discarded', async () => {
	const room = createRoom();
	const { record } = await storePendingMessage(room, historicalMessage(room, 'message'));
	const finishImport = delayKeyImport();
	const olderSweep = encryption.decryptPendingMessages(room.roomId);
	await waitForKeyImport();

	room.subscription!.oldRoomKeys = retainedKeys(2);
	jest.mocked(rsaDecrypt).mockResolvedValueOnce(exportedKey(2));
	await encryption.decryptPendingMessages(room.roomId);
	expect(record.msg).toBe('Decrypted message with key 02');

	finishImport(1);
	await olderSweep;
	expect(record.msg).toBe('Decrypted message with key 02');
	expect(record.e2e).toBe(E2E_STATUS.DONE);
});

it.each(['encrypted payload', 'revision'])('discards successful decryption if the stored %s changed', async change => {
	const room = createRoom();
	const { db, record } = await storePendingMessage(room, historicalMessage(room, 'original'));
	const finishImport = delayKeyImport();
	const sweep = encryption.decryptPendingMessages(room.roomId);
	await waitForKeyImport();

	await db.write(() =>
		record.update(row => {
			if (change === 'encrypted payload') {
				row.content = historicalMessage(room, 'edited').content;
			} else {
				row._updatedAt = new Date(200);
			}
		})
	);
	finishImport(1);
	await sweep;
	expect(record.e2e).toBe(E2E_STATUS.PENDING);
	expect(record.content).toEqual(historicalMessage(room, change === 'encrypted payload' ? 'edited' : 'original').content);
});

it('keeps the parent pending after a network failure and decrypts the whole Message on the next sweep', async () => {
	const room = createRoom();
	const parent = historicalMessage(room, 'parent', room.keyID);
	const { record } = await storePendingMessage(room, parent);
	const quoteLink = 'https://open.rocket.chat/channel/general?msg=quote';
	const plainLink = 'https://open.rocket.chat/channel/general?msg=plain-quote';
	const parentText = `See ${quoteLink} and ${plainLink}`;
	const quote: IMessage = {
		...historicalMessage(room, 'quote', room.keyID),
		u: { _id: 'test-user', username: 'tester' },
		ts: new Date(0),
		_updatedAt: new Date(0)
	};
	const plainQuote: IMessage = { ...quote, _id: 'plain-quote', t: 'uj', msg: 'Plain quote' };
	const encode = (text: string) => Buffer.from(EJSON.stringify({ text })).toString('base64');
	let networkAvailable = false;
	jest.mocked(getMessageById).mockResolvedValue(null);
	jest.mocked(getSingleMessage).mockImplementation(id => {
		if (id === 'plain-quote') return Promise.resolve(plainQuote);
		if (!networkAvailable) return Promise.reject(new Error('Network unavailable'));
		return Promise.resolve(quote);
	});
	jest
		.mocked(aesGcmDecrypt)
		.mockImplementation(ciphertext => Promise.resolve(encode(ciphertext === 'parent' ? parentText : 'Readable quote')));

	const partial = await room.decrypt(parent);
	expect(partial.msg).toBe(parentText);
	expect(partial.e2e).not.toBe(E2E_STATUS.DONE);
	expect(partial.attachments).toEqual([expect.objectContaining({ message_link: plainLink, text: 'Plain quote' })]);
	await encryption.decryptPendingMessages(room.roomId);
	expect(record.e2e).toBe(E2E_STATUS.PENDING);
	expect(record.content).toEqual(parent.content);

	networkAvailable = true;
	jest.mocked(aesGcmDecrypt).mockClear();
	await encryption.decryptPendingMessages(room.roomId);
	expect(jest.mocked(aesGcmDecrypt).mock.calls.map(([ciphertext]) => ciphertext)).toEqual(['parent', 'quote']);
	expect(record.msg).toBe(parentText);
	expect(record.e2e).toBe(E2E_STATUS.DONE);
	expect(record.attachments).toEqual([
		expect.objectContaining({ message_link: quoteLink, text: 'Readable quote' }),
		expect.objectContaining({ message_link: plainLink, text: 'Plain quote' })
	]);
});

it('keeps the parent pending without creating an attachment from a still-encrypted quote', async () => {
	const room = createRoom();
	const quoteLink = 'https://open.rocket.chat/channel/general?msg=quote';
	const parentText = `Parent Message ${quoteLink}`;
	jest.mocked(aesGcmDecrypt).mockResolvedValueOnce(Buffer.from(EJSON.stringify({ text: parentText })).toString('base64'));
	jest.mocked(getMessageById).mockResolvedValue(null);
	jest.mocked(getSingleMessage).mockResolvedValue({
		...historicalMessage(room, 'quote', 'missing-key'),
		msg: 'encrypted quote payload',
		u: { _id: 'test-user', username: 'tester' },
		ts: new Date(100),
		_updatedAt: new Date(100)
	});

	const decrypted = await room.decrypt(historicalMessage(room, 'parent'));

	expect(decrypted.msg).toBe(parentText);
	expect(decrypted.e2e).not.toBe(E2E_STATUS.DONE);
	expect(decrypted.attachments).toEqual([]);
});

it.each([
	{ scenario: 'with a deleted nested quote', hasSibling: false, expectedSiblings: [] },
	{
		scenario: 'with a deleted nested quote and a readable sibling',
		hasSibling: true,
		expectedSiblings: [
			expect.objectContaining({ message_link: 'https://open.rocket.chat/channel/general?msg=sibling', text: 'Readable sibling' })
		]
	}
])('preserves a readable quote card $scenario', async ({ hasSibling, expectedSiblings }) => {
	const room = createRoom();
	const quoteLink = 'https://open.rocket.chat/channel/general?msg=quote';
	const deletedLink = 'https://open.rocket.chat/channel/general?msg=deleted';
	const siblingLink = 'https://open.rocket.chat/channel/general?msg=sibling';
	const quoteText = ['Readable quote', deletedLink, ...(hasSibling ? [siblingLink] : [])].join(' ');
	const storedQuote: IMessage = {
		...historicalMessage(room, 'quote'),
		u: { _id: 'test-user', username: 'tester' },
		ts: new Date(100),
		_updatedAt: new Date(100)
	};
	jest.mocked(getMessageById).mockResolvedValue(null);
	jest.mocked(getSingleMessage).mockImplementation(id => {
		if (id === 'quote') return Promise.resolve(storedQuote);
		if (id === 'sibling') return Promise.resolve({ ...storedQuote, _id: id, t: 'uj', msg: 'Readable sibling' });
		return Promise.reject(new Error('Message was deleted'));
	});
	jest.mocked(aesGcmDecrypt).mockImplementation(ciphertext => {
		const text = ciphertext === 'parent' ? `Parent Message ${quoteLink}` : quoteText;
		return Promise.resolve(Buffer.from(EJSON.stringify({ text })).toString('base64'));
	});

	const decrypted = await room.decrypt(historicalMessage(room, 'parent'));

	expect(getSingleMessage).toHaveBeenCalledWith('deleted');
	expect(decrypted.e2e).toBe(E2E_STATUS.DONE);
	expect(decrypted.attachments).toEqual([
		expect.objectContaining({
			message_link: quoteLink,
			text: quoteText,
			attachments: expectedSiblings
		})
	]);
});
