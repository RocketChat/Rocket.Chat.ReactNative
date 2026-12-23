import { type Action } from 'redux';
import { buffers } from 'redux-saga';
import { takeLeading } from 'redux-saga/effects';
import { actionChannel, call, delay, flush, race, take } from 'typed-redux-saga';

import { DELETE_ACCOUNT, ENCRYPTION, LOGIN, LOGOUT, METEOR } from '../actions/actionsTypes';
import { type IEncryptionSet } from '../actions/encryption';
import log from '../lib/methods/helpers/log';
import { waitForSendsInFlight } from '../lib/methods/messageDelivery';
import { getMessageIdsToResend, resendStoredMessageAutomatically } from '../lib/methods/resendStoredMessage';
import { isLoginReady } from '../lib/services/waitForLoginReady';

const INTERVAL_BETWEEN_RESENDS_MS = 300;

const areKeysReady = (action: Action) => action.type === ENCRYPTION.SET && !!(action as IEncryptionSet).enabled;

const canStartResending = (action: Action) => action.type === LOGIN.SUCCESS || areKeysReady(action);

const resendWaitingMessages = function* resendWaitingMessages() {
	const messageIds = yield* call(getMessageIdsToResend);
	for (const messageId of messageIds) {
		let delivery = yield* call(resendStoredMessageAutomatically, messageId);
		while (delivery?.outcome === 'rate-limited') {
			yield* delay(delivery.retryAfterMs);
			delivery = yield* call(resendStoredMessageAutomatically, messageId);
		}
		if (delivery?.outcome === 'unanswered' || delivery?.outcome === 'unconfirmed') {
			return false;
		}
		yield* delay(INTERVAL_BETWEEN_RESENDS_MS);
	}
	return true;
};

const resendInOrder = function* resendInOrder() {
	const keysReady = yield* actionChannel(areKeysReady, buffers.sliding<Action>(1));
	try {
		let isConnectionAnswering = true;
		let keysBecameReady = true;
		while (isConnectionAnswering && keysBecameReady) {
			yield* call(waitForSendsInFlight);
			isConnectionAnswering = yield* call(resendWaitingMessages);
			keysBecameReady = (yield* flush(keysReady)).length > 0;
		}
	} catch (e) {
		log(e);
	} finally {
		keysReady.close();
	}
};

const handleReconnection = function* handleReconnection() {
	if (!isLoginReady()) {
		return;
	}
	yield* race({
		resent: call(resendInOrder),
		interrupted: take([METEOR.REQUEST, METEOR.DISCONNECT, LOGOUT, DELETE_ACCOUNT])
	});
};

const root = function* root() {
	yield takeLeading(canStartResending, handleReconnection);
};

export default root;
