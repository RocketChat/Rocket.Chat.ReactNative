import EJSON from 'ejson';
import { aesGcmDecrypt, rsaDecrypt, rsaImportKey } from '@rocket.chat/mobile-crypto';
import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';

import { type IMessage, type TMessageModel } from '~/definitions/IMessage';
import { type TSubscriptionModel } from '~/definitions/ISubscription';
import { E2E_MESSAGE_TYPE, E2E_STATUS } from '../../constants/keys';
import database from '../../database';
import Message from '../../database/model/Message';
import Subscription from '../../database/model/Subscription';
import Thread from '../../database/model/Thread';
import ThreadMessage from '../../database/model/ThreadMessage';
import appSchema from '../../database/schema/app';
import updateMessages from '../../methods/updateMessages';
import encryption from '../encryption';

jest.unmock('~/lib/encryption');
jest.mock('@rocket.chat/mobile-crypto', () => ({ aesGcmDecrypt: jest.fn(), rsaDecrypt: jest.fn(), rsaImportKey: jest.fn() }));
jest.mock('../../database', () => ({ __esModule: true, default: { active: null } }));
jest.mock('../../store/auxStore', () => ({
	store: { getState: () => ({ server: { server: 'https://open.rocket.chat', version: '8.4.0' }, settings: {} }) }
}));
jest.mock('../../services/sdk', () => {
	const { default: Api } = jest.requireActual('@rocket.chat/sdk/lib/api/api');
	const api = new Api({ host: 'https://open.rocket.chat' });
	return { __esModule: true, default: { get: api.get } };
});

const roomId = 'room';
const keyId = 'current';
const plaintexts = new Map<string, string>();
const serverMessages = new Map<string, IMessage>();
const originalFetch = global.fetch;
const fetchMock = jest.fn();

const answer = (status: number, body: object) => async () => ({ status, json: async () => body });
const deleted = answer(400, { success: false });
const quoteLink = (id: string) => `https://open.rocket.chat/group/room?msg=${id}`;

const encryptedMessage = (id: string, text: string) => {
	plaintexts.set(id, text);
	return {
		_id: id,
		rid: roomId,
		t: E2E_MESSAGE_TYPE,
		e2e: E2E_STATUS.PENDING,
		msg: '',
		u: { _id: 'author', username: 'author' },
		ts: '2026-01-01T00:00:00.000Z',
		_updatedAt: '2026-01-01T00:00:00.000Z',
		content: { kid: keyId, algorithm: 'rc.v2.aes-sha2', ciphertext: id, iv: 'AAAAAAAAAAAAAAAA' }
	} as unknown as IMessage;
};

const loadMessage = (message: IMessage) => updateMessages({ rid: roomId, update: [{ ...message }] });
const storedReply = async () => {
	const { e2e, msg, attachments } = await database.active.get<TMessageModel>('messages').find('reply');
	return { e2e, msg, attachments };
};

beforeEach(async () => {
	plaintexts.clear();
	serverMessages.clear();
	fetchMock.mockReset().mockImplementation(async (url: string) => {
		const message = serverMessages.get(new URL(url).searchParams.get('msgId') ?? '');
		return message ? answer(200, { success: true, message: { ...message } })() : deleted();
	});
	global.fetch = fetchMock;
	jest.mocked(rsaImportKey).mockResolvedValue('private-key');
	jest.mocked(rsaDecrypt).mockResolvedValue(EJSON.stringify({ k: Buffer.alloc(32, 1).toString('base64url'), alg: 'A256GCM' }));
	jest
		.mocked(aesGcmDecrypt)
		.mockImplementation(async id => Buffer.from(EJSON.stringify({ msg: plaintexts.get(id) })).toString('base64'));

	const adapter = new LokiJSAdapter({
		schema: appSchema,
		useWebWorker: false,
		useIncrementalIndexedDB: false,
		extraLokiOptions: { autosave: false }
	});
	const db = new Database({ adapter, modelClasses: [Message, Thread, ThreadMessage, Subscription] });
	Object.assign(database, { active: db });
	await db.write(() =>
		db.get<TSubscriptionModel>('subscriptions').create(subscription => {
			subscription._raw.id = roomId;
			subscription.rid = roomId;
			subscription.encrypted = true;
			subscription.e2eKeyId = keyId;
			subscription.E2EKey = keyId + Buffer.alloc(256, 1).toString('base64');
		})
	);
	encryption.privateKey = 'private-key';
	encryption.initialize('me');
});

afterEach(() => {
	encryption.stop();
	global.fetch = originalFetch;
});

it.each([
	{ reason: 'the quoted Message was deleted', respond: deleted },
	{
		reason: 'the quoted Room is not readable up to 8.9',
		respond: answer(400, {
			success: false,
			error: 'Not allowed [error-not-allowed]',
			errorType: 'error-not-allowed',
			details: { method: 'getSingleMessage' }
		})
	},
	{
		reason: 'the quoted Room is not readable from 9.0',
		respond: answer(403, { success: false, error: 'Not allowed', errorType: 'error-forbidden' })
	}
])('shows the Message and stops asking for the quote when $reason', async ({ respond }) => {
	const text = `${quoteLink('quote')} reply`;
	fetchMock.mockImplementation(respond);

	await loadMessage(encryptedMessage('reply', text));

	expect(await storedReply()).toEqual({ e2e: E2E_STATUS.DONE, msg: text, attachments: [] });
	expect(fetchMock).toHaveBeenCalledTimes(1);

	await encryption.decryptPendingMessages(roomId);
	await encryption.decryptPendingMessages(roomId);
	expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([
	{ failure: 'a database error', respond: answer(400, { success: false, error: 'connection pool closed' }) },
	{ failure: 'an exception without a message', respond: answer(400, { success: false, error: '' }) },
	{
		failure: 'another error type',
		respond: answer(400, { success: false, error: 'must be string', errorType: 'invalid-params' })
	},
	{ failure: 'an expired session', respond: answer(401, { success: false, error: 'You must be logged in to do this.' }) },
	{ failure: 'the rate limit', respond: answer(429, { success: false, error: 'Error, too many requests.' }) },
	{ failure: 'a server error', respond: answer(500, { success: false, error: 'Internal server error' }) },
	{ failure: 'a network error', respond: () => Promise.reject(new TypeError('Network request failed')) }
])('keeps the Message pending after $failure and adds the card once the quote loads', async ({ respond }) => {
	serverMessages.set('quote', encryptedMessage('quote', 'quoted text'));
	fetchMock.mockImplementationOnce(respond);

	await loadMessage(encryptedMessage('reply', `${quoteLink('quote')} reply`));
	expect((await storedReply()).e2e).toBe(E2E_STATUS.PENDING);

	await encryption.decryptPendingMessages(roomId);
	const reply = await storedReply();
	expect(reply.e2e).toBe(E2E_STATUS.DONE);
	expect(reply.attachments).toEqual([expect.objectContaining({ message_link: quoteLink('quote'), text: 'quoted text' })]);
});

it('keeps a readable Message readable when it loads again after its quote was deleted', async () => {
	const text = `${quoteLink('quote')} reply`;
	const message = encryptedMessage('reply', text);
	serverMessages.set('quote', encryptedMessage('quote', 'quoted text'));
	await loadMessage(message);
	expect((await storedReply()).e2e).toBe(E2E_STATUS.DONE);

	serverMessages.delete('quote');
	await loadMessage({ ...message, reactions: [{ _id: 'reaction', emoji: ':+1:', usernames: ['author'], names: ['author'] }] });

	expect(fetchMock).toHaveBeenCalledTimes(2);
	expect(await storedReply()).toMatchObject({ e2e: E2E_STATUS.DONE, msg: text });
});

it('keeps the card of a readable quote when the other quote is gone', async () => {
	serverMessages.set('quote', encryptedMessage('quote', 'quoted text'));

	await loadMessage(encryptedMessage('reply', `${quoteLink('deleted')} ${quoteLink('quote')} reply`));

	const reply = await storedReply();
	expect(reply.e2e).toBe(E2E_STATUS.DONE);
	expect(reply.attachments).toEqual([expect.objectContaining({ message_link: quoteLink('quote'), text: 'quoted text' })]);
});
