import { type ReactElement } from 'react';
import { Text } from 'react-native';

import { type IUser } from '~/definitions/IUser';
import { type VideoConferenceType } from '~/definitions/IVideoConference';
import i18n from '~/i18n';
import { useAppSelector } from '~/lib/hooks/useAppSelector';
import { useVideoConf } from '~/lib/hooks/useVideoConf';
import { useIsInActiveVoipCall } from '~/lib/services/voip/isInActiveVoipCall';
import { CallParticipants, type TCallUsers } from './CallParticipants';
import useStyle from './styles';
import Touch from '~/containers/Touch';

export default function VideoConferenceEnded({
	users,
	type,
	notAnswered,
	createdBy,
	rid
}: {
	users: TCallUsers;
	type: VideoConferenceType;
	notAnswered: boolean;
	createdBy: Pick<IUser, '_id' | 'username' | 'name'>;
	rid: string;
}): ReactElement {
	const style = useStyle();
	const username = useAppSelector(state => state.login.user.username);
	const { showInitCallActionSheet } = useVideoConf(rid);
	const isInActiveVoipCall = useIsInActiveVoipCall();

	if (type !== 'direct') {
		return notAnswered ? (
			<Text style={style.notAnswered}>{i18n.t('Call_was_not_answered')}</Text>
		) : (
			<CallParticipants users={users} />
		);
	}

	return (
		<>
			<Touch style={style.callToActionCallBack} onPress={showInitCallActionSheet} disabled={isInActiveVoipCall}>
				<Text style={style.callToActionCallBackText}>
					{createdBy.username === username ? i18n.t('Call_again') : i18n.t('Call_back')}
				</Text>
			</Touch>
			{notAnswered ? <Text style={style.callBack}>{i18n.t('Call_was_not_answered')}</Text> : null}
		</>
	);
}
