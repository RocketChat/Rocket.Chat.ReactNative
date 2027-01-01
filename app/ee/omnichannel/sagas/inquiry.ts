import { put, race, retry, take, takeLatest } from 'redux-saga/effects';

import { call } from 'typed-redux-saga';

import { appSelector } from '~/lib/hooks/useAppSelector';
import * as types from '~/actions/actionsTypes';
import { getRoutingConfig } from '~/lib/services/restApi';
import EventEmitter from '~/lib/methods/helpers/events';
import { inquiryFailure, inquirySetEnabled, inquirySuccess } from '../actions/inquiry';
import { getInquiriesQueued, isOmnichannelStatusAvailable } from '../lib';

const QUEUE_LOAD_TRIES = 2;
const QUEUE_RETRY_DELAY_MS = 5000;

const loadQueue = function* loadQueue() {
	const routingConfig = yield* call(getRoutingConfig);
	const user = yield* appSelector(state => state.login.user);
	const showQueue = routingConfig.showQueue && isOmnichannelStatusAvailable(user.statusLivechat);

	if (showQueue) {
		const serverVersion = yield* appSelector(state => state.server.version);

		const result = yield* call(getInquiriesQueued, serverVersion);
		if (result.success) {
			const { inquiries } = result;

			EventEmitter.emit('INQUIRY_SUBSCRIBE');

			yield put(inquirySuccess(inquiries));
		}
	}

	yield put(inquirySetEnabled(showQueue));
};

const handleRequest = function* handleRequest() {
	try {
		yield race({
			loaded: retry(QUEUE_LOAD_TRIES, QUEUE_RETRY_DELAY_MS, loadQueue),
			cancelled: take([types.INQUIRY.RESET, types.LOGOUT])
		});
	} catch (e) {
		yield put(inquiryFailure(e));
	}
};

const root = function* root() {
	yield takeLatest(types.INQUIRY.REQUEST, handleRequest);
};
export default root;
