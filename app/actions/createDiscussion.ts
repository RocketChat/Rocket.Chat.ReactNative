import { type Action } from 'redux';

import { type IServerRoom } from '../definitions/IRoom';
import { CREATE_DISCUSSION } from './actionsTypes';

export interface ICreateDiscussionRequestData {
	prid: string;
	pmid?: string;
	t_name: string;
	reply?: string;
	users: string[];
	encrypted?: boolean;
	category?: string;
}
interface ICreateDiscussionRequest extends Action {
	data: ICreateDiscussionRequestData;
}

export type TCreatedDiscussion = Pick<IServerRoom, 't' | 'prid'> & { rid: string };

interface ICreateDiscussionSuccess extends Action {
	data: TCreatedDiscussion;
}

interface ICreateDiscussionFailure extends Action {
	err: unknown;
}

export type TActionCreateDiscussion = ICreateDiscussionRequest & ICreateDiscussionSuccess & ICreateDiscussionFailure;

export function createDiscussionRequest(data: ICreateDiscussionRequestData): ICreateDiscussionRequest {
	return {
		type: CREATE_DISCUSSION.REQUEST,
		data
	};
}

export function createDiscussionSuccess(data: TCreatedDiscussion): ICreateDiscussionSuccess {
	return {
		type: CREATE_DISCUSSION.SUCCESS,
		data
	};
}

export function createDiscussionFailure(err: unknown): ICreateDiscussionFailure {
	return {
		type: CREATE_DISCUSSION.FAILURE,
		err
	};
}
