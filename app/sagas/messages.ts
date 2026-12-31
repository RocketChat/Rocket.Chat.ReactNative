import { takeLatest } from 'redux-saga/effects';
import { Q } from '@nozbe/watermelondb';

import { call } from 'typed-redux-saga';

import { type replyBroadcast } from '../actions/messages';
import { MESSAGES } from '../actions/actionsTypes';
import database from '../lib/database';
import log from '../lib/methods/helpers/log';
import { goRoom } from '../lib/methods/helpers/goRoom';
import { getIsMasterDetail } from '../lib/hooks/useMasterDetail';
import { createDirectMessage } from '../lib/methods/createDirectMessage';

const handleReplyBroadcast = function* handleReplyBroadcast({ message }: ReturnType<typeof replyBroadcast>) {
	try {
		const db = database.active;
		const username = message.u.username as string;
		const subsCollection = db.get('subscriptions');
		const query = subsCollection.query(Q.where('name', username));
		const subscriptions = yield* call([query, query.fetch]);

		const isMasterDetail = getIsMasterDetail();

		if (subscriptions.length) {
			goRoom({ item: subscriptions[0], isMasterDetail, messageId: message.id });
		} else {
			const result = yield* call(createDirectMessage, username);
			if (result?.success) {
				goRoom({ item: result?.room, isMasterDetail, messageId: message.id });
			}
		}
	} catch (e) {
		log(e);
	}
};

const root = function* root() {
	yield takeLatest(MESSAGES.REPLY_BROADCAST, handleReplyBroadcast);
};
export default root;
