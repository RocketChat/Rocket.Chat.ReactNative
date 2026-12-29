import { put, spawn as spawnSaga, take, takeLatest } from 'redux-saga/effects';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import { call } from 'typed-redux-saga';

import { type RoomType } from '../definitions/IRoom';
import { appSelector } from '../lib/hooks/useAppSelector';
import { CREATE_CHANNEL, LOGIN } from '../actions/actionsTypes';
import { createChannelFailure, type createChannelRequest, createChannelSuccess } from '../actions/createChannel';
import { showErrorAlert } from '../lib/methods/helpers/info';
import database from '../lib/database';
import I18n from '../i18n';
import { events, logEvent } from '../lib/methods/helpers/log';
import { goRoom } from '../lib/methods/helpers/goRoom';
import { getIsMasterDetail } from '../lib/hooks/useMasterDetail';
import { createTeam, createGroupChat, createChannel } from '../lib/services/restApi';
import { assignRoomToCategory } from '../lib/methods/assignRoomToCategory';
import { Encryption } from '../lib/encryption';

type TCreatedRoom = { rid?: string; t?: RoomType; name?: string };

const requestTeamRoom = function* requestTeamRoom(data: ReturnType<typeof createChannelRequest>['data']) {
	const { type, readOnly, broadcast, encrypted } = data;
	logEvent(events.CT_CREATE, {
		type: `${type}`,
		readOnly: `${readOnly}`,
		broadcast: `${broadcast}`,
		encrypted: `${encrypted}`
	});
	const result = yield* call(createTeam, data);
	if (!result?.success || !result.team?.roomId) {
		return undefined;
	}
	const { team } = result;
	return {
		...team,
		rid: team.roomId,
		t: (team.type ? 'p' : 'c') as RoomType
	};
};

const requestGroupRoom = function* requestGroupRoom() {
	logEvent(events.SELECTED_USERS_CREATE_GROUP);
	const result = yield* call(createGroupChat);
	if (!result?.success || !result.room?._id) {
		return undefined;
	}
	return { ...result.room, rid: result.room._id };
};

const requestChannelRoom = function* requestChannelRoom(data: ReturnType<typeof createChannelRequest>['data']) {
	const { type, readOnly, broadcast, encrypted } = data;
	logEvent(events.CR_CREATE, {
		type: type ? 'private' : 'public',
		readOnly,
		broadcast,
		encrypted
	});
	const result = yield* call(createChannel, data);
	if (result?.success === false) {
		return undefined;
	}
	const { channel, group } = result ?? {};
	const createdRid = channel?._id || group?._id;
	if (!createdRid) {
		return undefined;
	}
	return { ...channel, ...group, rid: createdRid };
};

const requestRoom = function* requestRoom(data: ReturnType<typeof createChannelRequest>['data']) {
	let sub: TCreatedRoom | undefined;
	if (data.isTeam) {
		sub = yield* requestTeamRoom(data);
	} else if (data.group) {
		sub = yield* requestGroupRoom();
	} else {
		sub = yield* requestChannelRoom(data);
	}
	const rid = sub?.rid;
	if (typeof rid !== 'string' || !rid.trim()) {
		throw new Error('The server did not return the created room');
	}
	return { ...sub, rid };
};

const handleRequest = function* handleRequest({ data }: ReturnType<typeof createChannelRequest>) {
	try {
		const auth = yield* appSelector(state => state.login.isAuthenticated);
		if (!auth) {
			yield take(LOGIN.SUCCESS);
		}

		const room = yield* requestRoom(data);
		try {
			const db = database.active;
			const subCollection = db.get('subscriptions');
			yield db.write(async () => {
				await subCollection.create(s => {
					s._raw = sanitizedRaw({ id: room.rid }, subCollection.schema);
					Object.assign(s, room);
				});
			});

			if (data.encrypted) {
				Encryption.encryptSubscription(room.rid);
			}
		} catch {
			// do nothing
		}
		yield spawnSaga(assignRoomToCategory, room.rid, data.category);
		yield put(createChannelSuccess(room));
	} catch (err) {
		logEvent(events[data.group ? 'SELECTED_USERS_CREATE_GROUP_F' : 'CR_CREATE_F']);
		yield put(createChannelFailure(err, data.isTeam));
	}
};

const handleSuccess = function* handleSuccess({ data }: ReturnType<typeof createChannelSuccess>) {
	const isMasterDetail = getIsMasterDetail();
	goRoom({ item: data, isMasterDetail });
};

const handleFailure = function handleFailure({ err, isTeam }: ReturnType<typeof createChannelFailure>) {
	const error = err as { reason?: string; data?: { error?: string; errorType?: string; details?: { channel_name?: string } } };
	const errorArray = [
		'room-name-already-exists',
		'error-team-creation',
		'unauthorized',
		'error-duplicate-channel-name',
		'error-invalid-room-name',
		'team-name-already-exists'
	];

	setTimeout(() => {
		let msg = '';
		const actionError = I18n.t('There_was_an_error_while_action', {
			action: isTeam ? I18n.t('creating_team') : I18n.t('creating_channel')
		});
		if (error?.data?.errorType && error.data.details?.channel_name) {
			msg = errorArray.includes(error.data.errorType)
				? I18n.t(error.data.errorType, { room_name: error.data.details.channel_name })
				: actionError;
		} else {
			const errorMessage = error?.data?.error;
			msg =
				error?.reason || (errorMessage && errorArray.includes(errorMessage) ? I18n.t(errorMessage) : errorMessage || actionError);
		}
		showErrorAlert(msg, isTeam ? I18n.t('Create_Team') : I18n.t('Create_Channel'));
	}, 300);
};

const root = function* root() {
	yield takeLatest(CREATE_CHANNEL.REQUEST, handleRequest);
	yield takeLatest(CREATE_CHANNEL.SUCCESS, handleSuccess);
	yield takeLatest(CREATE_CHANNEL.FAILURE, handleFailure);
};

export default root;
