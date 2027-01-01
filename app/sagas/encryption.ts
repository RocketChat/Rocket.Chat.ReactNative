import EJSON from 'ejson';
import { put, takeLatest } from 'redux-saga/effects';

import { call, race, take } from 'typed-redux-saga';

import { appSelector } from '../lib/hooks/useAppSelector';
import { type IApplicationState } from '../definitions/redux';
import { ENCRYPTION, LOGOUT, SERVER, SETTINGS } from '../actions/actionsTypes';
import { type IEncryptionDecodeKey, encryptionDecodeKeyFailure, encryptionSet } from '../actions/encryption';
import { Encryption } from '../lib/encryption';
import database from '../lib/database';
import UserPreferences from '../lib/methods/userPreferences';
import { getUserSelector } from '../selectors/login';
import log from '../lib/methods/helpers/log';
import { E2E_BANNER_TYPE, E2E_PRIVATE_KEY, E2E_PUBLIC_KEY, E2E_RANDOM_PASSWORD_KEY } from '../lib/constants/keys';
import { e2eFetchMyKeys } from '../lib/services/restApi';
import { readMessages } from '../lib/methods/readMessages';

const getServer = (state: IApplicationState) => state.server.server;
const getE2eEnable = (state: IApplicationState) => state.settings.E2E_Enable;

const waitForE2eEnable = function* waitForE2eEnable() {
	let e2eEnable;
	while (e2eEnable === undefined) {
		const { logout, selectServer } = yield* race({
			settingsAdded: take(SETTINGS.ADD),
			logout: take(LOGOUT),
			selectServer: take(SERVER.SELECT_REQUEST)
		});
		if (logout || selectServer) {
			return;
		}

		e2eEnable = yield* appSelector(getE2eEnable);
	}
	return e2eEnable;
};

const fetchKeysUnlessBothStored = function* fetchKeysUnlessBothStored(privateKey: string | null, publicKey: string | null) {
	if (privateKey && publicKey) {
		return;
	}
	return yield* call(e2eFetchMyKeys);
};

const handleEncryptionInit = function* handleEncryptionInit() {
	try {
		const server = yield* appSelector(getServer);
		const user = yield* appSelector(getUserSelector);
		const E2E_Enable = yield* appSelector(getE2eEnable);

		// Fetch server info to check E2E enable
		const serversDB = database.servers;
		const serversCollection = serversDB.get('servers');
		let serverInfo;
		try {
			serverInfo = yield* call([serversCollection, serversCollection.find], server);
		} catch {
			// Server not found
		}

		let e2eEnable = E2E_Enable;
		if (serverInfo?.E2E_Enable === undefined && E2E_Enable === undefined) {
			e2eEnable = yield* waitForE2eEnable();
		}

		// If E2E is disabled on server, skip
		if (!serverInfo?.E2E_Enable && !e2eEnable) {
			return;
		}

		// Fetch stored private e2e key for this server
		const storedPrivateKey = UserPreferences.getString(`${server}-${E2E_PRIVATE_KEY}`);
		const storedPublicKeyString = UserPreferences.getString(`${server}-${E2E_PUBLIC_KEY}`);

		// Fetch server stored e2e keys
		const keys = yield* fetchKeysUnlessBothStored(storedPrivateKey, storedPublicKeyString);

		// A private key was received from the server, but it's not saved locally yet
		// Show the banner asking for the password
		if (!storedPrivateKey && keys && 'privateKey' in keys && keys.privateKey) {
			yield put(encryptionSet(false, E2E_BANNER_TYPE.REQUEST_PASSWORD));
			return;
		}

		// Prevent parse undefined
		const storedPublicKey: Parameters<typeof Encryption.persistKeys>[1] | undefined = storedPublicKeyString
			? EJSON.parse(storedPublicKeyString)
			: undefined;

		if (storedPublicKey && storedPrivateKey) {
			// Persist these keys
			yield Encryption.persistKeys(server, storedPublicKey, storedPrivateKey);
		} else {
			// Create new keys since the user doesn't have any
			yield Encryption.createKeys(user.id, server);
		}

		// If the user has a private key stored, but never entered the password
		const storedRandomPassword = UserPreferences.getString(`${server}-${E2E_RANDOM_PASSWORD_KEY}`);

		if (storedRandomPassword) {
			yield put(encryptionSet(true, E2E_BANNER_TYPE.SAVE_PASSWORD));
		} else {
			yield put(encryptionSet(true));
		}

		// Decrypt all pending messages/subscriptions
		Encryption.initialize(user.id);
	} catch (e) {
		log(e);
	}
};

const handleEncryptionStop = function* handleEncryptionStop() {
	// Hide encryption banner
	yield put(encryptionSet());
	// Stop Encryption client
	Encryption.stop();
};

const handleEncryptionDecodeKey = function* handleEncryptionDecodeKey({ password }: IEncryptionDecodeKey) {
	try {
		const server = yield* appSelector(getServer);
		const user = yield* appSelector(getUserSelector);

		// Fetch server stored e2e keys
		const keys = yield* call(e2eFetchMyKeys);

		if (!keys || !('publicKey' in keys)) {
			throw new Error('Unable to fetch encryption keys');
		}
		const publicKey: Parameters<typeof Encryption.persistKeys>[1] = EJSON.parse(keys.publicKey);

		// Decode the current server key
		const privateKey = yield* call([Encryption, Encryption.decodePrivateKey], keys.privateKey, password, user.id);

		// Persist these decrypted keys
		yield Encryption.persistKeys(server, publicKey, privateKey);

		// Decrypt all pending messages/subscriptions
		Encryption.initialize(user.id);

		// Hide encryption banner
		yield put(encryptionSet(true));

		// If subscribed to a room, read it
		const subscribedRoom = yield* appSelector(state => state.room.subscribedRoom);
		if (subscribedRoom) {
			yield readMessages(subscribedRoom);
		}
	} catch (e) {
		log(e);
		// Can't decrypt user private key
		yield put(encryptionDecodeKeyFailure());
	}
};

const root = function* root() {
	yield takeLatest(ENCRYPTION.INIT, handleEncryptionInit);
	yield takeLatest(ENCRYPTION.STOP, handleEncryptionStop);
	yield takeLatest(ENCRYPTION.DECODE_KEY, handleEncryptionDecodeKey);
};
export default root;
