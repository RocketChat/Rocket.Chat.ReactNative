import { Alert } from 'react-native';
import { delay, put, race, take, takeLatest, throttle, cancel } from 'redux-saga/effects';

import { type Action } from 'redux';
import { type Task } from 'redux-saga';
import { actionChannel, call, fork, take as takeTyped } from 'typed-redux-saga';

import { type ERoomType } from '../definitions/ERoomType';
import { type RoomType } from '../definitions/IRoom';
import EventEmitter from '../lib/methods/helpers/events';
import Navigation from '../lib/navigation/appNavigation';
import * as types from '../actions/actionsTypes';
import {
	type deleteRoom as deleteRoomAction,
	type forwardRoom,
	type IRoomHistoryRequest,
	type leaveRoom as leaveRoomAction,
	type removedRoom,
	roomRemovalFinished,
	type userTyping
} from '../actions/room';
import log, { events, logEvent } from '../lib/methods/helpers/log';
import I18n from '../i18n';
import { showErrorAlert } from '../lib/methods/helpers/info';
import { LISTENER } from '../containers/Toast';
import { leaveRoom, deleteRoom, leaveTeam, deleteTeam, forwardLivechat, emitTyping } from '../lib/services/restApi';
import getMoreMessages from '../lib/methods/getMoreMessages';
import { getIsMasterDetail } from '../lib/hooks/useMasterDetail';
import { getMessageById } from '../lib/database/services/Message';

function* watchHistoryRequests() {
	const requestChan = yield* actionChannel<IRoomHistoryRequest>(types.ROOM.HISTORY_REQUEST);
	while (true) {
		const { rid, t, loaderId } = yield* takeTyped(requestChan);

		const loaderItem = yield* call(getMessageById, loaderId);
		console.log(`[history] request ${loaderId} loaderFound=${!!loaderItem}`);
		if (loaderItem) {
			try {
				yield getMoreMessages({ rid, t, loaderItem });
				console.log(`[history] finished ${loaderId}`);
			} catch (e) {
				console.log(`[history] failed ${loaderId}: ${(e as { message?: string } | undefined)?.message ?? JSON.stringify(e)}`);
				log(e);
			} finally {
				yield put({ type: types.ROOM.HISTORY_FINISHED, loaderId });
			}
		}
	}
}

let inactiveTypingTask: Task | null = null;

const clearUserTyping = function* clearUserTyping({ rid, status }: Pick<ReturnType<typeof userTyping>, 'rid' | 'status'>) {
	try {
		if (!status) {
			yield emitTyping(rid, false);
			if (inactiveTypingTask) {
				yield cancel(inactiveTypingTask);
			}
		}
	} catch (e) {
		log(e);
	}
};

const clearInactiveTyping = function* clearInactiveTyping({ rid }: { rid: string }) {
	yield delay(5000);
	yield clearUserTyping({ rid, status: false });
};

const watchUserTyping = function* watchUserTyping({ rid, status, args }: ReturnType<typeof userTyping>) {
	try {
		if (status) {
			yield emitTyping(rid, status, args);
			if (inactiveTypingTask) {
				yield cancel(inactiveTypingTask);
			}
			inactiveTypingTask = yield* fork(clearInactiveTyping, { rid });
		}
	} catch (e) {
		log(e);
	}
};

const waitForRemovedRoom = function* waitForRemovedRoom(rid: string) {
	yield race({
		removed: take(
			(action: Action): action is ReturnType<typeof removedRoom> =>
				action.type === types.ROOM.REMOVED && 'rid' in action && action.rid === rid
		),
		timeout: delay(3000)
	});
};

const handleRemovedRoom = function* handleRemovedRoom(rid: string, roomType: ERoomType, actionType: 'leave' | 'delete') {
	const isMasterDetail = getIsMasterDetail();
	Navigation.popToTop(isMasterDetail);

	if (actionType === 'leave') {
		EventEmitter.emit(LISTENER, {
			message: roomType === 'team' ? I18n.t('Left_The_Team_Successfully') : I18n.t('Left_The_Room_Successfully')
		});
	}
	if (actionType === 'delete') {
		EventEmitter.emit(LISTENER, {
			message: roomType === 'team' ? I18n.t('Deleted_The_Team_Successfully') : I18n.t('Deleted_The_Room_Successfully')
		});
	}

	yield waitForRemovedRoom(rid);
};

const handleLeaveRoom = function* handleLeaveRoom({ room, roomType, selected }: ReturnType<typeof leaveRoomAction>) {
	logEvent(events.RA_LEAVE);
	try {
		let result: { success?: boolean } = {};

		if (roomType === 'channel') {
			result = yield* call(leaveRoom, room.rid, room.t as RoomType);
		} else if (roomType === 'team') {
			result = yield* call(leaveTeam, { teamId: room.teamId!, ...(selected && { rooms: selected }) });
		}

		if (result?.success) {
			yield handleRemovedRoom(room.rid, roomType, 'leave');
		}
	} catch (e) {
		logEvent(events.RA_LEAVE_F);
		const error = e as { data?: { errorType?: string; error?: string } };
		if (error.data && error.data.errorType === 'error-you-are-last-owner') {
			Alert.alert(I18n.t('Oops'), I18n.t(error.data.errorType));
		} else if (error?.data?.error === 'last-owner-can-not-be-removed') {
			Alert.alert(I18n.t('Oops'), I18n.t(error.data.error));
		} else {
			Alert.alert(I18n.t('Oops'), I18n.t('There_was_an_error_while_action', { action: I18n.t('leaving_room') }));
		}
	} finally {
		yield put(roomRemovalFinished(room.rid));
	}
};

const handleDeleteRoom = function* handleDeleteRoom({ room, rid, roomType, selected }: ReturnType<typeof deleteRoomAction>) {
	logEvent(events.RI_EDIT_DELETE);
	try {
		let result: { success?: boolean } = {};

		if (roomType === 'channel') {
			result = yield* call(deleteRoom, rid, room.t as RoomType);
		} else if (roomType === 'team') {
			result = yield* call(deleteTeam, { teamId: room.teamId!, ...(selected && { roomsToRemove: selected }) });
		}

		if (result?.success) {
			yield handleRemovedRoom(rid, roomType, 'delete');
		}
	} catch (e) {
		logEvent(events.RI_EDIT_DELETE_F);
		Alert.alert(
			I18n.t('Oops'),
			I18n.t('There_was_an_error_while_action', {
				action: roomType === 'team' ? I18n.t('deleting_team') : I18n.t('deleting_room')
			})
		);
	} finally {
		yield put(roomRemovalFinished(rid));
	}
};

const handleForwardRoom = function* handleForwardRoom({ rid, transferData }: ReturnType<typeof forwardRoom>) {
	try {
		const result = yield* call(forwardLivechat, transferData);
		if (result === true) {
			const isMasterDetail = getIsMasterDetail();
			if (isMasterDetail) {
				Navigation.navigate('DrawerNavigator');
			} else {
				Navigation.navigate('RoomsListView');
			}
			yield waitForRemovedRoom(rid);
		} else {
			showErrorAlert(I18n.t('No_available_agents_to_transfer'), I18n.t('Oops'));
		}
	} catch (e) {
		showErrorAlert((e as { reason: string }).reason, I18n.t('Oops'));
	} finally {
		yield put(roomRemovalFinished(rid));
	}
};

const root = function* root() {
	yield takeLatest<ReturnType<typeof userTyping>>(types.ROOM.USER_TYPING, clearUserTyping);
	yield throttle(3000, types.ROOM.USER_TYPING, watchUserTyping);
	yield takeLatest(types.ROOM.LEAVE, handleLeaveRoom);
	yield takeLatest(types.ROOM.DELETE, handleDeleteRoom);
	yield takeLatest(types.ROOM.FORWARD, handleForwardRoom);
	yield watchHistoryRequests();
};
export default root;
