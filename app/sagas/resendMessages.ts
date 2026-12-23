import { type Action } from 'redux';
import { takeLatest } from 'redux-saga/effects';
import { call, delay, race, take } from 'typed-redux-saga';

import { DELETE_ACCOUNT, ENCRYPTION, LOGIN, LOGOUT, METEOR } from '../actions/actionsTypes';
import { type IEncryptionSet } from '../actions/encryption';
import log from '../lib/methods/helpers/log';
import { hasSendsInFlight, waitForSendsInFlight } from '../lib/methods/messageDelivery';
import { getMessageIdsToResend, resendStoredMessageAutomatically } from '../lib/methods/resendStoredMessage';
import { isLoginReady } from '../lib/services/waitForLoginReady';

const SENDS_IN_FLIGHT_GRACE_MS = 5000;
const INTERVAL_BETWEEN_RESENDS_MS = 300;

const canStartResending = (action: Action) =>
	action.type === LOGIN.SUCCESS || (action.type === ENCRYPTION.SET && (action as IEncryptionSet).enabled);

const resendWaitingMessages = function* resendWaitingMessages() {
	const messageIds = yield* call(getMessageIdsToResend);
	for (const messageId of messageIds) {
		let delivery = yield* call(resendStoredMessageAutomatically, messageId);
		while (delivery?.outcome === 'rate-limited') {
			yield* delay(delivery.retryAfterMs);
			delivery = yield* call(resendStoredMessageAutomatically, messageId);
		}
		if (delivery?.outcome === 'unanswered') {
			return;
		}
		yield* delay(INTERVAL_BETWEEN_RESENDS_MS);
	}
};

const resendAfterSendsInFlight = function* resendAfterSendsInFlight() {
	try {
		yield* race({ settled: call(waitForSendsInFlight), timeout: delay(SENDS_IN_FLIGHT_GRACE_MS) });
		yield* call(resendWaitingMessages);
		if (hasSendsInFlight()) {
			yield* call(waitForSendsInFlight);
			yield* call(resendWaitingMessages);
		}
	} catch (e) {
		log(e);
	}
};

const handleReconnection = function* handleReconnection() {
	if (!isLoginReady()) {
		return;
	}
	yield* race({
		resent: call(resendAfterSendsInFlight),
		interrupted: take([METEOR.REQUEST, METEOR.DISCONNECT, LOGOUT, DELETE_ACCOUNT])
	});
};

const root = function* root() {
	yield takeLatest(canStartResending, handleReconnection);
};

export default root;
