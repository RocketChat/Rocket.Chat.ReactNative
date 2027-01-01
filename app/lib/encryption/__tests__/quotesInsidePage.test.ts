import EJSON from 'ejson';
import { aesGcmDecrypt, rsaDecrypt, rsaImportKey } from '@rocket.chat/mobile-crypto';
import { Database } from '@nozbe/watermelondb';
import LokiJSAdapter from '@nozbe/watermelondb/adapters/lokijs';

import { type IAttachment } from '~/definitions/IAttachment';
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
const requestsPerMinute = 10;
const plaintexts = new Map<string, object>();
const serverMessages = new Map<string, IMessage>();
const originalFetch = global.fetch;
const fetchMock = jest.fn();

const answer = (status: number, body: object) => ({ status, json: async () => body });
const requestedId = (url: string) => new URL(url).searchParams.get('msgId') ?? '';
const requestedIds = () => fetchMock.mock.calls.map(([url]) => requestedId(url));
const answerRequest = async (url: string) => {
	if (fetchMock.mock.calls.length > requestsPerMinute) {
		return answer(429, { success: false, error: 'Error, too many requests.' });
	}
	const message = serverMessages.get(requestedId(url));
	return message ? answer(200, { success: true, message: { ...message } }) : answer(400, { success: false });
};

const quoteLink = (id: string) => `https://open.rocket.chat/group/room?msg=${id}`;
const quoting = (...ids: string[]) => `${ids.map(quoteLink).join(' ')} reply`;
const timestamp = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();

const plainMessage = (id: string, minute: number, fields: object = {}) => {
	const message = {
		_id: id,
		rid: roomId,
		msg: id,
		u: { _id: 'author', username: 'author' },
		ts: timestamp(minute),
		_updatedAt: timestamp(minute),
		...fields
	} as unknown as IMessage;
	serverMessages.set(id, message);
	return message;
};

const encryptedMessage = (id: string, minute: number, msg: string, content: object = {}) => {
	plaintexts.set(id, { msg, ...content });
	return plainMessage(id, minute, {
		t: E2E_MESSAGE_TYPE,
		e2e: E2E_STATUS.PENDING,
		msg: '',
		content: { kid: keyId, algorithm: 'rc.v2.aes-sha2', ciphertext: id, iv: 'AAAAAAAAAAAAAAAA' }
	});
};

const loadPage = (page: IMessage[]) => updateMessages({ rid: roomId, update: page.map(message => ({ ...message })) });
const storedMessage = (id: string) => database.active.get<TMessageModel>('messages').find(id);
const countCards = (attachments: IAttachment[] = []): number =>
	attachments.reduce((total, attachment) => total + 1 + countCards(attachment.attachments), 0);

beforeEach(async () => {
	plaintexts.clear();
	serverMessages.clear();
	fetchMock.mockReset().mockImplementation(answerRequest);
	global.fetch = fetchMock;
	jest.mocked(rsaImportKey).mockResolvedValue('private-key');
	jest.mocked(rsaDecrypt).mockResolvedValue(EJSON.stringify({ k: Buffer.alloc(32, 1).toString('base64url'), alg: 'A256GCM' }));
	jest
		.mocked(aesGcmDecrypt)
		.mockReset()
		.mockImplementation(async id => Buffer.from(EJSON.stringify(plaintexts.get(id))).toString('base64'));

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

it('loads a newest-first reply chain without requests and decrypts each Message once', async () => {
	const chain = Array.from({ length: 20 }, (_, index) =>
		encryptedMessage(`m${index}`, index, index ? quoting(`m${index - 1}`) : 'first')
	);

	await loadPage(chain.toReversed());

	expect(fetchMock).not.toHaveBeenCalled();
	expect(aesGcmDecrypt).toHaveBeenCalledTimes(20);
	const newest = await storedMessage('m19');
	expect(newest.e2e).toBe(E2E_STATUS.DONE);
	expect(newest.attachments).toEqual([expect.objectContaining({ message_link: quoteLink('m18'), text: quoting('m17') })]);
});

it('keeps decryptions and the stored row small when each Message quotes the previous one twice', async () => {
	const page = Array.from({ length: 15 }, (_, index) =>
		encryptedMessage(`m${index}`, index, index ? quoting(`m${index - 1}`, `m${index - 1}`) : 'first')
	);

	await loadPage(page.toReversed());

	expect(aesGcmDecrypt).toHaveBeenCalledTimes(15);
	const { attachments } = await storedMessage('m14');
	expect(countCards(attachments)).toBe(6);
	expect(JSON.stringify(attachments).length).toBeLessThan(5000);
});

it.each([
	{ cycle: 'a Message quotes itself', quotes: { first: 'first' } },
	{ cycle: 'two Messages quote each other', quotes: { first: 'second', second: 'first' } }
])('finishes loading the page when $cycle', async ({ quotes }) => {
	const page = Object.entries(quotes).map(([id, quotedId], index) => encryptedMessage(id, index, quoting(quotedId)));

	await loadPage(page);

	const stored = await Promise.all(page.map(({ _id }) => storedMessage(_id)));
	expect(stored.map(({ msg }) => msg)).toEqual(Object.values(quotes).map(quotedId => quoting(quotedId)));
});

it('asks for all quotes outside the page at once and drops the card of a deleted one', async () => {
	const quotedIds = Array.from({ length: 8 }, (_, index) => `old${index}`);
	quotedIds.forEach((id, index) => encryptedMessage(id, index, id));
	serverMessages.delete('old0');
	const page = quotedIds.map((id, index) => encryptedMessage(`reply${index}`, 10 + index, quoting(id)));
	let releaseAnswers = () => {};
	const allRequested = new Promise<void>(resolve => {
		releaseAnswers = resolve;
	});
	fetchMock.mockImplementation(async url => {
		if (fetchMock.mock.calls.length === quotedIds.length) {
			releaseAnswers();
		}
		await allRequested;
		return answerRequest(url);
	});

	await loadPage(page);

	expect(requestedIds().sort()).toEqual(quotedIds);
	const stored = await Promise.all(page.map(({ _id }) => storedMessage(_id)));
	expect(stored.map(({ e2e }) => e2e)).toEqual(quotedIds.map(() => E2E_STATUS.DONE));
	expect(stored.map(({ attachments }) => attachments?.[0]?.text)).toEqual([undefined, ...quotedIds.slice(1)]);
});

it('asks the server for a quote whose page copy is still pending', async () => {
	encryptedMessage('outside', 0, 'outside');
	const page = [encryptedMessage('quoted', 1, quoting('outside')), encryptedMessage('reply', 2, quoting('quoted'))];
	fetchMock.mockImplementationOnce(async () => answer(500, { success: false, error: 'Internal server error' }));

	await loadPage(page);

	expect(requestedIds()).toEqual(['outside', 'quoted', 'outside']);
	expect((await storedMessage('quoted')).e2e).toBe(E2E_STATUS.PENDING);
	const reply = await storedMessage('reply');
	expect(reply.e2e).toBe(E2E_STATUS.DONE);
	expect(reply.attachments).toEqual([expect.objectContaining({ message_link: quoteLink('quoted'), text: quoting('outside') })]);
});

it.each([
	{
		quote: 'a plain Message',
		createQuoted: () => [plainMessage('quoted', 1, { alias: 'Alias', attachments: [{ title: 'preview', ts: timestamp(0) }] })]
	},
	{
		quote: 'a Message with its own quote',
		createQuoted: () => [encryptedMessage('nested', 0, 'nested'), encryptedMessage('quoted', 1, quoting('nested'))]
	},
	{
		quote: 'an encrypted file',
		createQuoted: () => [
			encryptedMessage('quoted', 1, 'caption', {
				attachments: [{ title: 'file.png', title_link: '/file-upload/file.png', encryption: { iv: 'iv', key: { k: 'key' } } }]
			})
		]
	}
])('shows the same card from the page as from the server for $quote', async ({ createQuoted }) => {
	const quoted = createQuoted();
	const reply = encryptedMessage('reply', 2, quoting('quoted'));
	const [replyFromServer] = await encryption.decryptMessages([reply]);
	expect(requestedIds()).toContain('quoted');
	fetchMock.mockClear();

	const page = await encryption.decryptMessages([reply, ...quoted]);

	expect(fetchMock).not.toHaveBeenCalled();
	expect(page[0].attachments).toHaveLength(1);
	expect(page[0]).toEqual(replyFromServer);
});

it('keeps the file of a quote at the depth limit and leaves out the quote below it', async () => {
	const page = [
		encryptedMessage('reply', 3, quoting('quoted')),
		encryptedMessage('quoted', 2, quoting('nested')),
		encryptedMessage('nested', 1, quoting('deepest'), { attachments: [{ title: 'file.png' }] }),
		encryptedMessage('deepest', 0, 'deepest')
	];

	const [reply] = await encryption.decryptMessages(page);

	const nestedCard = reply.attachments?.[0].attachments?.[0];
	expect(nestedCard?.message_link).toBe(quoteLink('nested'));
	expect(nestedCard?.attachments).toEqual([expect.objectContaining({ title: 'file.png' })]);
});

it('returns Messages in the order they came and reuses an earlier one with the same timestamp', async () => {
	const page = [
		encryptedMessage('newest', 2, 'newest'),
		encryptedMessage('quoted', 1, 'quoted'),
		encryptedMessage('reply', 1, quoting('quoted')),
		encryptedMessage('oldest', 0, 'oldest')
	];

	const decrypted = await encryption.decryptMessages(page);

	expect(decrypted.map(({ _id }) => _id)).toEqual(['newest', 'quoted', 'reply', 'oldest']);
	expect(fetchMock).not.toHaveBeenCalled();
});
