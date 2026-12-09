import { memo } from 'react';
import { Text } from 'react-native';

import i18n from '~/i18n';
import useStyle from './styles';

const VideoConferenceDirect = memo(() => {
	const style = useStyle();

	return <Text style={style.callBack}>{i18n.t('Waiting_for_answer')}</Text>;
});

export default VideoConferenceDirect;
