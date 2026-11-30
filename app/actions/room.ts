import { type Action } from 'redux';

import { type ERoomType } from '../definitions/ERoomType';
import { type RoomType } from '../definitions/IRoom';
import { ROOM } from './actionsTypes';

// TYPE RETURN RELATED
type ISelected = string[];

export interface ITransferData {
	roomId: string;
	userId?: string;
	departmentId?: string;
}

// ACTION RETURN RELATED
type IBaseReturn = Action & {
	rid: string;
};

type TSubscribeRoom = IBaseReturn;
type TUnsubscribeRoom = IBaseReturn;

type TRoomTarget = {
	rid?: string;
	_id?: string;
	t?: string;
	teamId?: string;
};

const pickRoomTarget = ({ rid, _id, t, teamId }: TRoomTarget): TRoomTarget => ({ rid, _id, t, teamId });

type ILeaveRoom = Action & {
	roomType: ERoomType;
	room: TRoomTarget;
	selected?: ISelected;
};

type IDeleteRoom = Action & {
	roomType: ERoomType;
	room: TRoomTarget;
	selected?: ISelected;
};

type IForwardRoom = Action & {
	transferData: ITransferData;
	rid: string;
};

type IUserTypingArgs = {
	tmid?: string;
};

type IUserTyping = Action & {
	rid: string;
	status: boolean;
	args?: IUserTypingArgs;
};

export type IRoomHistoryRequest = Action & {
	rid: string;
	t: RoomType;
	loaderId: string;
};

export type IRoomHistoryFinished = Action & {
	loaderId: string;
};

export type IRoomHistoryUiLoaderPush = Action & {
	loaderId: string;
};

export type IRoomHistoryUiLoaderPop = Action & {
	loaderId: string;
};

export type TActionsRoom = TSubscribeRoom &
	TUnsubscribeRoom &
	ILeaveRoom &
	IDeleteRoom &
	IForwardRoom &
	IUserTyping &
	IRoomHistoryRequest &
	IRoomHistoryFinished &
	IRoomHistoryUiLoaderPush &
	IRoomHistoryUiLoaderPop;

export function subscribeRoom(rid: string): TSubscribeRoom {
	return {
		type: ROOM.SUBSCRIBE,
		rid
	};
}

export function unsubscribeRoom(rid: string): TUnsubscribeRoom {
	return {
		type: ROOM.UNSUBSCRIBE,
		rid
	};
}

export function leaveRoom(roomType: ERoomType, room: TRoomTarget, selected?: ISelected): ILeaveRoom {
	return {
		type: ROOM.LEAVE,
		room: pickRoomTarget(room),
		roomType,
		selected
	};
}

export function deleteRoom(roomType: ERoomType, room: TRoomTarget, selected?: ISelected): IDeleteRoom {
	return {
		type: ROOM.DELETE,
		room: pickRoomTarget(room),
		roomType,
		selected
	};
}

export function forwardRoom(rid: string, transferData: ITransferData): IForwardRoom {
	return {
		type: ROOM.FORWARD,
		transferData,
		rid
	};
}

export function removedRoom(): Action {
	return {
		type: ROOM.REMOVED
	};
}

export function userTyping(rid: string, status = true, args?: IUserTypingArgs): IUserTyping {
	return {
		type: ROOM.USER_TYPING,
		rid,
		status,
		args
	};
}

export function roomHistoryRequest({ rid, t, loaderId }: { rid: string; t: RoomType; loaderId: string }): IRoomHistoryRequest {
	return {
		type: ROOM.HISTORY_REQUEST,
		rid,
		t,
		loaderId
	};
}

export function roomHistoryFinished({ loaderId }: { loaderId: string }): IRoomHistoryFinished {
	return {
		type: ROOM.HISTORY_FINISHED,
		loaderId
	};
}

export function roomHistoryUiLoaderPush({ loaderId }: { loaderId: string }): IRoomHistoryUiLoaderPush {
	return {
		type: ROOM.HISTORY_UI_LOADER_PUSH,
		loaderId
	};
}

export function roomHistoryUiLoaderPop({ loaderId }: { loaderId: string }): IRoomHistoryUiLoaderPop {
	return {
		type: ROOM.HISTORY_UI_LOADER_POP,
		loaderId
	};
}
