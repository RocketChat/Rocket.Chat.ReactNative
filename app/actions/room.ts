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
interface IBaseReturn extends Action {
	rid: string;
}

type TSubscribeRoom = IBaseReturn;
type TUnsubscribeRoom = IBaseReturn;
type TRemovedRoom = IBaseReturn;
type TRoomRemovalFinished = IBaseReturn;

interface IRoomRemovalDetails {
	t?: string;
	teamId?: string;
}

type TLeaveRoom = IRoomRemovalDetails & { rid: string };
type TDeleteRoom = IRoomRemovalDetails & ({ rid: string; _id?: string } | { rid?: string; _id: string });

interface ILeaveRoom extends Action {
	roomType: ERoomType;
	room: TLeaveRoom;
	selected?: ISelected;
}

interface IDeleteRoom extends Action {
	roomType: ERoomType;
	room: TDeleteRoom;
	rid: string;
	selected?: ISelected;
}

interface IForwardRoom extends Action {
	transferData: ITransferData;
	rid: string;
}

type IUserTypingArgs = {
	tmid?: string;
};

interface IUserTyping extends Action {
	rid: string;
	status: boolean;
	args?: IUserTypingArgs;
}

export interface IRoomHistoryRequest extends Action {
	rid: string;
	t: RoomType;
	loaderId: string;
}

export interface IRoomHistoryFinished extends Action {
	loaderId: string;
}

export interface IRoomHistoryUiLoaderPush extends Action {
	loaderId: string;
}

export interface IRoomHistoryUiLoaderPop extends Action {
	loaderId: string;
}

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

export function leaveRoom(roomType: ERoomType, room: TLeaveRoom, selected?: ISelected): ILeaveRoom {
	return {
		type: ROOM.LEAVE,
		room,
		roomType,
		selected
	};
}

export function deleteRoom(roomType: ERoomType, room: TDeleteRoom, selected?: ISelected): IDeleteRoom {
	return {
		type: ROOM.DELETE,
		room,
		rid: room.rid || room._id!,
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

export function removedRoom(rid: string): TRemovedRoom {
	return {
		type: ROOM.REMOVED,
		rid
	};
}

export function roomRemovalFinished(rid: string): TRoomRemovalFinished {
	return {
		type: ROOM.REMOVAL_FINISHED,
		rid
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
