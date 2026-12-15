import EJSON from 'ejson';
import { aesGcmDecrypt, rsaDecrypt } from '@rocket.chat/mobile-crypto';

import { type IMessage } from '~/definitions/IMessage';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { E2E_MESSAGE_TYPE } from '../../constants/keys';
import encryption from '../encryption';
import EncryptionRoom from '../room';
import { bufferToB64, bufferToB64URI, bufferToHex } from '../utils';

jest.unmock('../encryption');
jest.mock('@rocket.chat/mobile-crypto', () => ({ aesGcmDecrypt: jest.fn(), rsaDecrypt: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('../../database', () => ({}));
jest.mock('../../database/services/Subscription', () => ({}));
jest.mock('../../database/services/Message', () => ({}));
jest.mock('../../methods/getSingleMessage', () => ({}));
jest.mock('../../methods/userPreferences', () => ({}));
jest.mock('../../services/restApi', () => ({}));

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

const historicalMessage = (room: EncryptionRoom, id: string) =>
	({
		_id: id,
		t: E2E_MESSAGE_TYPE,
		rid: room.roomId,
		msg: '',
		content: { kid: historicalKeyId, algorithm: 'rc.v2.aes-sha2', ciphertext: id, iv: 'AAAAAAAAAAAAAAAA' }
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

beforeEach(() => {
	jest.resetAllMocks();
	encryption.privateKey = 'synthetic-private-key';
	jest.mocked(rsaDecrypt).mockResolvedValue(exportedKey(1));
	jest
		.mocked(aesGcmDecrypt)
		.mockImplementation(async (ciphertext, key) =>
			Buffer.from(EJSON.stringify({ text: `Decrypted ${ciphertext} with key ${key.slice(0, 2)}` })).toString('base64')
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
	jest.mocked(rsaDecrypt).mockImplementation(async ciphertext => exportedKey(ciphertext === wrappedKey(1) ? 1 : 2));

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
