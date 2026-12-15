import { put, spawn as spawnSaga, take, takeLatest } from 'redux-saga/effects';
import { sanitizedRaw } from '@nozbe/watermelondb/RawRecord';

import { call } from 'typed-redux-saga';

import { type ITeam } from '../definitions/ITeam';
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

const handleRequest = function* handleRequest({ data }: ReturnType<typeof createChannelRequest>) {
	try {
		const auth = yield* appSelector(state => state.login.isAuthenticated);
		if (!auth) {
			yield take(LOGIN.SUCCESS);
		}

		let sub: { rid?: string; t?: RoomType; name?: string } | undefined;
		if (data.isTeam) {
			const { type, readOnly, broadcast, encrypted } = data;
			logEvent(events.CT_CREATE, {
				type: `${type}`,
				readOnly: `${readOnly}`,
				broadcast: `${broadcast}`,
				encrypted: `${encrypted}`
			});
			const { team } = (yield* call(createTeam, data)) as { team: ITeam };
			sub = {
				rid: team?.roomId,
				...team,
				t: team.type ? 'p' : 'c'
			};
		} else if (data.group) {
			logEvent(events.SELECTED_USERS_CREATE_GROUP);
			const result = yield* call(createGroupChat);
			if (result.success) {
				sub = Object.assign({ rid: result.room?._id }, result.room);
			}
		} else {
			const { type, readOnly, broadcast, encrypted } = data;
			logEvent(events.CR_CREATE, {
				type: type ? 'private' : 'public',
				readOnly,
				broadcast,
				encrypted
			});
			const result = yield* call(createChannel, data);
			const { channel, group } = result ?? {};
			sub = { rid: channel?._id || group?._id, ...channel, ...group };
		}
		try {
			const db = database.active;
			const subCollection = db.get('subscriptions');
			yield db.write(async () => {
				await subCollection.create(s => {
					s._raw = sanitizedRaw({ id: sub!.rid }, subCollection.schema);
					Object.assign(s, sub);
				});
			});

			if (data.encrypted) {
				Encryption.encryptSubscription(sub!.rid as string);
			}
		} catch {
			// do nothing
		}
		yield spawnSaga(assignRoomToCategory, sub!.rid as string, data.category);
		yield put(createChannelSuccess(sub!));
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
