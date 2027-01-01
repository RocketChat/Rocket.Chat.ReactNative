import { useContext, useEffect, useState } from 'react';

import { MessageRoomStoreContext, useRid, type MessageRoomStore } from '~/containers/message/stores/MessageRoomStore';
import { VideoConferenceStatus } from '~/definitions/IVideoConference';
import { type ResultFor, type Serialized } from '~/definitions/rest/helpers';
import { useEndpointData } from '~/lib/hooks/useEndpointData';
import { emitter } from '~/lib/methods/helpers/emitter';

const INFO_ENDPOINT = 'video-conference.info';
const FINAL_STATUSES = [VideoConferenceStatus.EXPIRED, VideoConferenceStatus.ENDED, VideoConferenceStatus.DECLINED];

type VideoConferenceInfo = Serialized<ResultFor<'GET', typeof INFO_ENDPOINT>>;

let finishedCallsByRoom = new WeakMap<MessageRoomStore, Map<string, VideoConferenceInfo>>();

emitter.on('videoConfUpdated', () => {
	finishedCallsByRoom = new WeakMap();
});

const getFinishedCall = (room: MessageRoomStore | null, callId: string) =>
	room ? finishedCallsByRoom.get(room)?.get(callId) : undefined;

const keepFinishedCall = (room: MessageRoomStore, callId: string, info: VideoConferenceInfo) => {
	const finishedCalls = finishedCallsByRoom.get(room) ?? new Map<string, VideoConferenceInfo>();
	finishedCalls.set(callId, info);
	finishedCallsByRoom.set(room, finishedCalls);
};

const isFinished = (info: VideoConferenceInfo) => info.success && !!info.endedAt && FINAL_STATUSES.includes(info.status);

export const useVideoConferenceInfo = (callId: string) => {
	const room = useContext(MessageRoomStoreContext);
	const [keptCall] = useState(() => getFinishedCall(room, callId));
	const [shouldRequest, setShouldRequest] = useState(!keptCall);
	const endpoint = (shouldRequest ? INFO_ENDPOINT : '') as typeof INFO_ENDPOINT;
	const { result: loadedCall, error, reload } = useEndpointData(endpoint, { callId });
	const result = loadedCall ?? keptCall;
	const roomRid = useRid();
	const rid = result?.success ? result.rid : roomRid;

	useEffect(() => {
		if (room && loadedCall && isFinished(loadedCall)) {
			keepFinishedCall(room, callId, loadedCall);
		}
	}, [room, callId, loadedCall]);

	useEffect(() => {
		const requestAgain = () => {
			setShouldRequest(true);
			reload();
		};
		const onUpdate = (updatedCallId: string) => {
			if (updatedCallId === callId) {
				requestAgain();
			}
		};
		const onRoomReconnected = (reconnectedRid: string) => {
			if (getFinishedCall(room, callId)) return;
			if (!rid || reconnectedRid === rid) {
				requestAgain();
			}
		};
		emitter.on('videoConfUpdated', onUpdate);
		emitter.on('roomReconnected', onRoomReconnected);
		return () => {
			emitter.off('videoConfUpdated', onUpdate);
			emitter.off('roomReconnected', onRoomReconnected);
		};
	}, [room, callId, rid, reload]);

	const participants = result?.success ? result.users.filter(user => user.joined !== false) : [];

	return { result, error, participants };
};
