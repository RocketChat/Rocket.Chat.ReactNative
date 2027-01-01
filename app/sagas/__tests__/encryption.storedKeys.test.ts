jest.mock('~/lib/methods/userPreferences', () => ({
	__esModule: true,
	default: {
		getString: jest.fn()
	}
}));

jest.mock('~/lib/services/restApi', () => ({
	e2eFetchMyKeys: jest.fn()
}));

jest.mock('~/lib/methods/readMessages', () => ({
	readMessages: jest.fn()
}));

jest.mock('~/lib/methods/helpers/log', () => ({
	__esModule: true,
	default: jest.fn()
}));

jest.mock('~/lib/encryption', () => ({
	Encryption: {
		initialize: jest.fn(),
		persistKeys: jest.fn(),
		createKeys: jest.fn(),
		decodePrivateKey: jest.fn(),
		stop: jest.fn()
	}
}));

jest.mock('~/lib/database', () => ({
	__esModule: true,
	default: {
		servers: {
			get: () => ({
				find: () => Promise.resolve({ E2E_Enable: true })
			})
		}
	}
}));

import encryptionRoot from '../encryption';
import { encryptionInit, encryptionStop } from '~/actions/encryption';
import { setUser } from '~/actions/login';
import { selectServerSuccess } from '~/actions/server';
import { E2E_BANNER_TYPE, E2E_PRIVATE_KEY, E2E_PUBLIC_KEY, E2E_RANDOM_PASSWORD_KEY } from '~/lib/constants/keys';
import { Encryption } from '~/lib/encryption';
import log from '~/lib/methods/helpers/log';
import UserPreferences from '~/lib/methods/userPreferences';
import { e2eFetchMyKeys } from '~/lib/services/restApi';
import { cancelSagaTasks, createRecordingStore, flushSagaMicrotasks } from '~/lib/testUtils/sagaStore';

type ServerKeys = Awaited<ReturnType<typeof e2eFetchMyKeys>>;

const SERVER_URL = 'https://open.rocket.chat';
const USER = { id: 'user-1', token: 'token-1', username: 'diego' };
const PUBLIC_KEY = { kty: 'RSA', n: 'stored-public-key' };
const PRIVATE_KEY = '{"kty":"RSA","d":"stored-private-key"}';
const STORED_PUBLIC_KEY = { [E2E_PUBLIC_KEY]: JSON.stringify(PUBLIC_KEY) };
const STORED_PRIVATE_KEY = { [E2E_PRIVATE_KEY]: PRIVATE_KEY };
const BOTH_KEYS = { ...STORED_PUBLIC_KEY, ...STORED_PRIVATE_KEY };
const KEYS_ON_SERVER: ServerKeys = { success: true, publicKey: 'server-public-key', privateKey: 'server-private-key' };
const NO_KEYS_ON_SERVER: ServerKeys = { success: true, publicKey: undefined, privateKey: undefined } as unknown as ServerKeys;
const TOO_MANY_REQUESTS = { status: 429 };

const storeOnPhone = (storedValues: Record<string, string>) => {
	jest
		.mocked(UserPreferences.getString)
		.mockImplementation(
			requestedKey => Object.entries(storedValues).find(([key]) => requestedKey === `${SERVER_URL}-${key}`)?.[1] ?? null
		);
};

const signIn = () => {
	const { store } = createRecordingStore(encryptionRoot);
	store.dispatch(selectServerSuccess({ server: SERVER_URL, version: '8.0.0', name: 'Open' }));
	store.dispatch(setUser(USER));
	return store;
};

const startEncryption = async (store: ReturnType<typeof signIn>) => {
	store.dispatch(encryptionInit());
	await flushSagaMicrotasks();
};

describe('encryption saga: start-up with keys stored on the phone', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		jest.mocked(e2eFetchMyKeys).mockReset().mockResolvedValue(KEYS_ON_SERVER);
		jest.mocked(Encryption.persistKeys).mockReset().mockResolvedValue(undefined);
		jest.mocked(Encryption.initialize).mockReset();
	});

	afterEach(() => {
		cancelSagaTasks();
	});

	describe('both keys stored', () => {
		beforeEach(() => {
			storeOnPhone(BOTH_KEYS);
		});

		it('enables encryption with the stored keys without asking the server', async () => {
			const store = signIn();
			await startEncryption(store);

			expect(store.getState().encryption).toMatchObject({ enabled: true, banner: '' });
			expect(Encryption.persistKeys).toHaveBeenCalledWith(SERVER_URL, PUBLIC_KEY, PRIVATE_KEY);
			expect(Encryption.initialize).toHaveBeenCalledWith(USER.id);
			expect(e2eFetchMyKeys).not.toHaveBeenCalled();
		});

		it('enables encryption when the server would refuse the keys request', async () => {
			jest.mocked(e2eFetchMyKeys).mockRejectedValue(TOO_MANY_REQUESTS);
			const store = signIn();
			await startEncryption(store);

			expect(store.getState().encryption.enabled).toBe(true);
		});

		it('persists the keys, then enables encryption, then decrypts pending messages', async () => {
			const store = signIn();
			const enabledWhen: Record<string, boolean> = {};
			let finishPersisting = () => {};
			jest.mocked(Encryption.persistKeys).mockReturnValue(
				new Promise<void>(resolve => {
					finishPersisting = resolve;
				})
			);
			jest.mocked(Encryption.initialize).mockImplementation(() => {
				enabledWhen.decrypting = store.getState().encryption.enabled;
			});

			await startEncryption(store);
			enabledWhen.persisting = store.getState().encryption.enabled;
			finishPersisting();
			await flushSagaMicrotasks();

			expect(enabledWhen).toEqual({ persisting: false, decrypting: true });
		});

		it('asks the user to save the generated password while it is still stored', async () => {
			storeOnPhone({ ...BOTH_KEYS, [E2E_RANDOM_PASSWORD_KEY]: 'generated password' });
			const store = signIn();
			await startEncryption(store);

			expect(store.getState().encryption).toMatchObject({ enabled: true, banner: E2E_BANNER_TYPE.SAVE_PASSWORD });
		});

		it('keeps encryption off and logs the error when the stored public key cannot be parsed', async () => {
			storeOnPhone({ ...BOTH_KEYS, [E2E_PUBLIC_KEY]: 'not json' });
			const store = signIn();
			await startEncryption(store);

			expect(store.getState().encryption).toMatchObject({ enabled: false, banner: '' });
			expect(log).toHaveBeenCalledWith(expect.any(SyntaxError));
			expect(Encryption.createKeys).not.toHaveBeenCalled();
			expect(Encryption.initialize).not.toHaveBeenCalled();
		});

		it('stays off after a stop that arrives while the server is slow to answer', async () => {
			let answer = (_keys: ServerKeys) => {};
			jest.mocked(e2eFetchMyKeys).mockReturnValue(
				new Promise<ServerKeys>(resolve => {
					answer = resolve;
				})
			);
			const store = signIn();
			await startEncryption(store);

			store.dispatch(encryptionStop());
			answer(KEYS_ON_SERVER);
			await flushSagaMicrotasks();

			expect(store.getState().encryption.enabled).toBeFalsy();
		});

		it('stays enabled and decrypts again on a second start when the server refuses requests', async () => {
			jest.mocked(e2eFetchMyKeys).mockRejectedValue(TOO_MANY_REQUESTS);
			const store = signIn();
			await startEncryption(store);
			await startEncryption(store);

			expect(store.getState().encryption.enabled).toBe(true);
			expect(Encryption.initialize).toHaveBeenCalledTimes(2);
		});
	});

	describe('a key missing', () => {
		it('creates new keys when only the private key is stored', async () => {
			storeOnPhone(STORED_PRIVATE_KEY);
			const store = signIn();
			await startEncryption(store);

			expect(e2eFetchMyKeys).toHaveBeenCalledTimes(1);
			expect(Encryption.createKeys).toHaveBeenCalledWith(USER.id, SERVER_URL);
			expect(Encryption.persistKeys).not.toHaveBeenCalled();
			expect(store.getState().encryption.enabled).toBe(true);
		});

		it.each([
			['only the public key is stored', STORED_PUBLIC_KEY],
			['the only stored key is a public key that cannot be parsed', { [E2E_PUBLIC_KEY]: 'not json' }],
			['no key is stored', {}]
		])('asks for the password when %s and the server has a private key', async (_case, storedValues) => {
			storeOnPhone(storedValues);
			const store = signIn();
			await startEncryption(store);

			expect(store.getState().encryption).toMatchObject({ enabled: false, banner: E2E_BANNER_TYPE.REQUEST_PASSWORD });
			expect(Encryption.createKeys).not.toHaveBeenCalled();
			expect(Encryption.initialize).not.toHaveBeenCalled();
		});

		it.each([
			['only the public key is stored', STORED_PUBLIC_KEY],
			['no key is stored', {}]
		])('creates new keys when %s and the server has none', async (_case, storedValues) => {
			storeOnPhone(storedValues);
			jest.mocked(e2eFetchMyKeys).mockResolvedValue(NO_KEYS_ON_SERVER);
			const store = signIn();
			await startEncryption(store);

			expect(Encryption.createKeys).toHaveBeenCalledWith(USER.id, SERVER_URL);
			expect(store.getState().encryption.enabled).toBe(true);
		});

		it.each([
			['private', STORED_PUBLIC_KEY],
			['public', STORED_PRIVATE_KEY]
		])(
			'keeps encryption off without creating keys when the %s key is missing and the request is refused',
			async (_key, storedValues) => {
				storeOnPhone(storedValues);
				jest.mocked(e2eFetchMyKeys).mockRejectedValue(TOO_MANY_REQUESTS);
				const store = signIn();
				await startEncryption(store);

				expect(store.getState().encryption.enabled).toBe(false);
				expect(Encryption.createKeys).not.toHaveBeenCalled();
			}
		);
	});
});
