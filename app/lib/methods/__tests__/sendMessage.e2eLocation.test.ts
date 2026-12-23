import { Alert } from 'react-native';

import { messagesStatus } from '../../constants/messagesStatus';
import { E2E_MESSAGE_TYPE, E2E_STATUS } from '../../constants/keys';
import { resendMessage, sendMessage } from '../sendMessage';
import { createBatchMock, createWriterLock, makeFakeRecord } from '../../database/__tests__/mockedWatermelonDB';

type FakeRecord = Record<string, any>;

interface FakeCollection {
	schema: Record<string, unknown>;
	records: Map<string, FakeRecord>;
	find: (id: string) => Promise<FakeRecord>;
	prepareCreate: (updater: (m: FakeRecord) => void) => FakeRecord;
}

const makeRecord = (debugName: string, fields: FakeRecord = {}): FakeRecord => makeFakeRecord(debugName, fields);

const makeCollection = (name: string): FakeCollection => {
	const collection: FakeCollection = {
		schema: {},
		records: new Map(),
		find: (id: string) => {
			const existing = collection.records.get(id);
			if (!existing) {
				return Promise.reject(new Error(`Record ${name}#${id} not found`));
			}
			return Promise.resolve(existing);
		},
		prepareCreate: (updater: (m: FakeRecord) => void) => {
			const record = makeRecord(`${name}#created`);
			updater(record);
			record._preparedState = 'create';
			const id = record._raw?.id;
			if (id) {
				record.id = id;
				collection.records.set(id, record);
			}
			return record;
		}
	};
	return collection;
};

let collections: Record<string, FakeCollection> = {};
const mockGetCollection = (name: string): FakeCollection => {
	if (!collections[name]) {
		collections[name] = makeCollection(name);
	}
	return collections[name];
};

const mockDbBatch = createBatchMock();
const mockDbWrite = createWriterLock();

jest.mock('../../database', () => ({
	__esModule: true,
	default: {
		active: {
			get: (name: string) => mockGetCollection(name),
			write: (callback: () => Promise<void>) => mockDbWrite(callback),
			batch: (...args: unknown[]) => mockDbBatch(...args)
		}
	}
}));

jest.mock('@nozbe/watermelondb/RawRecord', () => ({
	sanitizedRaw: (raw: unknown) => raw
}));

const mockEncryptMessage = jest.fn<Promise<any>, any[]>();
jest.mock('../../encryption', () => ({
	Encryption: {
		encryptMessage: (...args: unknown[]) => mockEncryptMessage(...args)
	}
}));

const mockPost = jest.fn<Promise<any>, unknown[]>(() => Promise.resolve({ success: true, message: {} }));
jest.mock('../../services/sdk', () => ({
	__esModule: true,
	default: {
		post: (...args: unknown[]) => mockPost(...args)
	}
}));

const encryptAsE2E = async ({ msg: _msg, ...message }: FakeRecord) => ({
	...message,
	t: E2E_MESSAGE_TYPE,
	e2e: E2E_STATUS.PENDING,
	content: { algorithm: 'x', ciphertext: 'y' }
});

describe('location never leaves inside an E2E message', () => {
	const rid = 'GENERAL';
	const user = { id: 'userId', username: 'rocket.cat', name: 'Rocket Cat' };
	const location = { type: 'Point' as const, coordinates: [10.5, 20.25] as [number, number] };

	beforeEach(() => {
		jest.clearAllMocks();
		collections = {};
		mockEncryptMessage.mockReset();
		mockEncryptMessage.mockImplementation(encryptAsE2E);
	});

	it('does not post a location share once the room encrypts it, and stores it as failed', async () => {
		await sendMessage(rid, '', undefined, user, { location });

		expect(mockPost).not.toHaveBeenCalled();
		const [stored] = [...mockGetCollection('messages').records.values()];
		expect(stored.location).toEqual(location);
		expect(stored.status).toBe(messagesStatus.ERROR);
	});

	it('does not post a location resend once the room encrypts it', async () => {
		const model: FakeRecord = { id: 'messageId', msg: '', subscription: { id: rid }, status: messagesStatus.ERROR, location };
		model.update = jest.fn((updater: (m: FakeRecord) => void) => Promise.resolve(updater(model)));
		const stored = makeRecord('messages#messageId', { status: messagesStatus.TEMP, location });
		mockGetCollection('messages').records.set('messageId', stored);
		mockGetCollection('subscriptions').records.set(
			rid,
			makeRecord(`subscriptions#${rid}`, { encrypted: false, federated: false })
		);

		const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

		await resendMessage(model as any);

		expect(mockEncryptMessage).toHaveBeenCalledWith(expect.objectContaining({ location }));
		expect(mockPost).not.toHaveBeenCalled();
		expect(stored.status).toBe(messagesStatus.ERROR);
		expect(alertSpy).toHaveBeenCalledWith("Locations can't be shared in this room.");
		alertSpy.mockRestore();
	});

	it('still posts an encrypted text message', async () => {
		await sendMessage(rid, 'hello', undefined, user);

		expect(mockPost).toHaveBeenCalledWith('chat.sendMessage', {
			message: expect.objectContaining({ t: E2E_MESSAGE_TYPE })
		});
	});
});
