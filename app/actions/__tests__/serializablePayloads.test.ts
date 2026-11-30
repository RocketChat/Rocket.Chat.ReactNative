import { findNonSerializableValue } from '@reduxjs/toolkit';

import { ERoomType } from '../../definitions/ERoomType';
import { type IMessage } from '../../definitions/IMessage';
import { deleteRoom, leaveRoom } from '../room';
import { replyBroadcast } from '../messages';

class FakeModel {
	collection = { database: {} };
	constructor(fields: Record<string, unknown>) {
		Object.assign(this, fields);
	}
}

const roomModel = new FakeModel({ rid: 'room-id', _id: 'sub-id', t: 'c', teamId: 'team-id' }) as unknown as {
	rid: string;
	_id: string;
	t: string;
	teamId: string;
};

const messageModel = new FakeModel({ id: 'message-id', u: { _id: 'user-id', username: 'alice' } }) as unknown as IMessage;

describe('actions built from database records stay serializable', () => {
	it.each([
		['leaveRoom', leaveRoom(ERoomType.t, roomModel, ['child-room'])],
		['deleteRoom', deleteRoom(ERoomType.c, roomModel)],
		['replyBroadcast', replyBroadcast(messageModel)]
	])('%s', (_name, action) => {
		expect(findNonSerializableValue(action)).toBe(false);
	});
});
