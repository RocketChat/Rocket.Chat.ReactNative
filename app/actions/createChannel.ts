import { type Action } from 'redux';

import { type TCreateChannelResult } from '../reducers/createChannel';
import { type TGoRoomItem } from '../lib/methods/helpers/goRoom';
import { CREATE_CHANNEL } from './actionsTypes';

interface ICreateChannelRequest extends Action {
	data: TCreateChannelResult;
}

interface ICreateChannelSuccess extends Action {
	data: TGoRoomItem;
}

interface ICreateChannelFailure extends Action {
	err: unknown;
	isTeam?: boolean;
}

export type TActionCreateChannel = ICreateChannelRequest & ICreateChannelSuccess & ICreateChannelFailure;

export function createChannelRequest(data: TCreateChannelResult): ICreateChannelRequest {
	return {
		type: CREATE_CHANNEL.REQUEST,
		data
	};
}

export function createChannelSuccess(data: TGoRoomItem): ICreateChannelSuccess {
	return {
		type: CREATE_CHANNEL.SUCCESS,
		data
	};
}

export function createChannelFailure(err: unknown, isTeam?: boolean): ICreateChannelFailure {
	return {
		type: CREATE_CHANNEL.FAILURE,
		err,
		isTeam
	};
}
