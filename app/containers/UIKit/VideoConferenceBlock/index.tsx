import { type ReactElement } from 'react';

import { VideoConferenceStatus } from '~/definitions/IVideoConference';
import { VideoConferenceBaseContainer } from './components/VideoConferenceBaseContainer';
import VideoConferenceDirect from './components/VideoConferenceDirect';
import VideoConferenceEnded from './components/VideoConferenceEnded';
import VideoConferenceOutgoing from './components/VideoConferenceOutgoing';
import VideoConferenceSkeletonLoading from './components/VideoConferenceSkeletonLoading';
import VideoConferenceIssue from './components/VideoConferenceIssue';
import { useVideoConferenceInfo } from './useVideoConferenceInfo';

export default function VideoConferenceBlock({ callId, blockId }: { callId: string; blockId: string }): ReactElement {
	const { result, error, participants } = useVideoConferenceInfo(callId);

	if (result?.success) {
		const { type, status, createdBy, rid, discussionRid } = result;

		if ('endedAt' in result) {
			const notAnswered =
				type === 'direct'
					? status === VideoConferenceStatus.EXPIRED || status === VideoConferenceStatus.DECLINED
					: !participants.some(user => user.username !== createdBy.username);
			return (
				<VideoConferenceBaseContainer variant='ended' discussionRid={discussionRid}>
					<VideoConferenceEnded createdBy={createdBy} rid={rid} type={type} notAnswered={notAnswered} users={participants} />
				</VideoConferenceBaseContainer>
			);
		}

		if (type === 'direct' && status === VideoConferenceStatus.CALLING) {
			return (
				<VideoConferenceBaseContainer variant='incoming' discussionRid={discussionRid}>
					<VideoConferenceDirect />
				</VideoConferenceBaseContainer>
			);
		}

		return (
			<VideoConferenceBaseContainer variant='outgoing' discussionRid={discussionRid}>
				<VideoConferenceOutgoing blockId={blockId} users={participants} />
			</VideoConferenceBaseContainer>
		);
	}

	if (result?.error || error) return <VideoConferenceIssue />;

	return <VideoConferenceSkeletonLoading />;
}
