import EJSON from 'ejson';
import { aesGcmDecrypt, rsaDecrypt, rsaImportKey, type JWK } from '@rocket.chat/mobile-crypto';
import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';

import subscribeRooms, { roomsSubscription } from '../rooms';
import { E2E_MESSAGE_TYPE, E2E_STATUS } from '~/lib/constants/keys';
import database from '~/lib/database';
import Message from '~/lib/database/model/Message';
import Room from '~/lib/database/model/Room';
import Subscription from '~/lib/database/model/Subscription';
import Thread from '~/lib/database/model/Thread';
import ThreadMessage from '~/lib/database/model/ThreadMessage';
import appSchema from '~/lib/database/schema/app';
import { Encryption } from '~/lib/encryption';
import { bufferToB64, bufferToB64URI } from '~/lib/encryption/utils';
import { type TMessageModel } from '~/definitions/IMessage';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import sdk from '~/lib/services/sdk';

const mockState = {
	room: { subscribedRoom: null, removalsInFlight: {} },
	server: { server: 'https://open.rocket.chat', version: '8.4.0' },
	login: { user: { id: 'me', username: 'me' } }
};

jest.unmock('~/lib/encryption');
jest.unmock('~/lib/encryption/encryption');
jest.mock('@rocket.chat/mobile-crypto', () => ({ aesGcmDecrypt: jest.fn(), rsaDecrypt: jest.fn(), rsaImportKey: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('~/lib/database', () => ({ __esModule: true, default: { active: null } }));
jest.mock('~/lib/services/sdk', () => ({
	__esModule: true,
	default: {
		host: 'https://open.rocket.chat',
		onStreamData: jest.fn(() => Promise.resolve({ stop: jest.fn() })),
		subscribeNotifyUser: jest.fn(() => Promise.resolve())
	}
}));
jest.mock('~/lib/services/restApi', () => ({ e2eRequestRoomKey: jest.fn(() => Promise.resolve()) }));
jest.mock('~/lib/store/auxStore', () => ({ store: { getState: () => mockState, dispatch: jest.fn() } }));
jest.mock('~/lib/methods/userPreferences', () => ({ __esModule: true, default: { setString: jest.fn() } }));
jest.mock('../../getSingleMessage', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../updateMessages', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../getRoom', () => ({ getRoom: jest.fn() }));
jest.mock('~/lib/apps/actions', () => ({ handlePayloadUserInteraction: jest.fn() }));

const keyId = 'current';
const roomKey = keyId + bufferToB64(new Uint8Array(256).fill(1).buffer);
const exportedKey = EJSON.stringify({ k: bufferToB64URI(new Uint8Array(32).fill(1).buffer), alg: 'A256GCM' });
const encryptedRids = ['encrypted-1', 'encrypted-2', 'encrypted-3', 'encrypted-4'];

let db: Database;

const receive = (stream: string, payload: object) => {
	const [[, handler]] = jest.mocked(sdk.onStreamData).mock.calls as unknown as [[string, (message: object) => void]];
	handler({ msg: 'changed', fields: { eventName: `me/${stream}`, args: ['updated', payload] } });
};

const receiveEncryptedMessage = (rid: string) => {
	const now = new Date();
	receive('subscriptions-changed', {
		_id: `sub-${rid}`,
		rid,
		t: 'p',
		name: rid,
		open: true,
		unread: 1,
		encrypted: true,
		e2eKeyId: keyId,
		E2EKey: roomKey
	});
	receive('rooms-changed', {
		_id: rid,
		t: 'p',
		encrypted: true,
		e2eKeyId: keyId,
		lm: now,
		_updatedAt: now,
		lastMessage: {
			_id: `message-${rid}`,
			rid,
			t: E2E_MESSAGE_TYPE,
			e2e: E2E_STATUS.PENDING,
			msg: '',
			content: { kid: keyId, algorithm: 'rc.v2.aes-sha2', ciphertext: rid, iv: 'AAAAAAAAAAAAAAAA' },
			ts: now,
			_updatedAt: now,
			u: { _id: 'other', username: 'other' }
		}
	});
};

beforeEach(async () => {
	jest.clearAllMocks();
	jest.mocked(rsaImportKey).mockResolvedValue('private-key');
	jest.mocked(rsaDecrypt).mockResolvedValue(exportedKey);
	jest
		.mocked(aesGcmDecrypt)
		.mockImplementation(async ciphertext => Buffer.from(EJSON.stringify({ text: `Decrypted ${ciphertext}` })).toString('base64'));
	db = new Database({
		adapter: new LokiJSAdapter({ schema: appSchema, useWebWorker: false, useIncrementalIndexedDB: false }),
		modelClasses: [Subscription, Room, Message, Thread, ThreadMessage]
	});
	Object.assign(database, { active: db });
	await Encryption.persistKeys('https://open.rocket.chat', {} as JWK, '{}');
	Encryption.initialize('me');
	subscribeRooms();
});

afterEach(() => {
	roomsSubscription?.stop();
	Encryption.stop();
});

it('decrypts the preview and the last message of every encrypted room in a window of several writes', async () => {
	encryptedRids.forEach(receiveEncryptedMessage);
	await new Promise(resolve => setTimeout(resolve, 900));

	for (const rid of encryptedRids) {
		const decrypted = { e2e: E2E_STATUS.DONE, msg: `Decrypted ${rid}` };
		expect((await db.get<TSubscriptionModel>('subscriptions').find(rid)).lastMessage).toMatchObject(decrypted);
		expect(await db.get<TMessageModel>('messages').find(`message-${rid}`)).toMatchObject(decrypted);
	}
});
