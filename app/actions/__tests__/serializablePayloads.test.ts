import { isPlain } from '@reduxjs/toolkit';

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

const isDeepPlain = (value: unknown): boolean =>
	isPlain(value) && (typeof value !== 'object' || value === null || Object.values(value).every(isDeepPlain));

describe('actions carrying room or message records', () => {
	const roomModel = new FakeModel({
		rid: 'room-id',
		_id: 'sub-id',
		t: 'c',
		teamId: 'team-id',
		name: 'general'
	}) as unknown as {
		rid: string;
		_id: string;
		t: string;
		teamId: string;
	};

	it('leaveRoom keeps only the fields the saga reads', () => {
		const action = leaveRoom(ERoomType.t, roomModel, ['child-room']);
		expect(action.room).toEqual({
			rid: 'room-id',
			_id: 'sub-id',
			t: 'c',
			teamId: 'team-id'
		});
		expect(isDeepPlain(action)).toBe(true);
	});

	it('deleteRoom keeps only the fields the saga reads', () => {
		const action = deleteRoom(ERoomType.c, roomModel);
		expect(action.room).toEqual({
			rid: 'room-id',
			_id: 'sub-id',
			t: 'c',
			teamId: 'team-id'
		});
		expect(isDeepPlain(action)).toBe(true);
	});

	it('replyBroadcast keeps only the message id and author username', () => {
		const messageModel = new FakeModel({
			id: 'message-id',
			msg: 'hello',
			u: { _id: 'user-id', username: 'alice', name: 'Alice' }
		}) as unknown as IMessage;
		const action = replyBroadcast(messageModel);
		expect(action.message).toEqual({
			id: 'message-id',
			u: { username: 'alice' }
		});
		expect(isDeepPlain(action)).toBe(true);
	});
});
