import { useEffect } from 'react';

import { useEndpointData } from '~/lib/hooks/useEndpointData';
import { emitter } from '~/lib/methods/helpers/emitter';

export const useVideoConferenceInfo = (callId: string) => {
	const { result, error, reload } = useEndpointData('video-conference.info', { callId });
	const rid = result?.success ? result.rid : undefined;

	useEffect(() => {
		const onUpdate = (updatedCallId: string) => {
			if (updatedCallId === callId) {
				reload();
			}
		};
		const onRoomReconnected = (reconnectedRid: string) => {
			if (rid && reconnectedRid === rid) {
				reload();
			}
		};
		emitter.on('videoConfUpdated', onUpdate);
		emitter.on('roomReconnected', onRoomReconnected);
		return () => {
			emitter.off('videoConfUpdated', onUpdate);
			emitter.off('roomReconnected', onRoomReconnected);
		};
	}, [callId, rid, reload]);

	const participants = result?.success ? result.users.filter(user => user.joined !== false) : [];

	return { result, error, participants };
};
