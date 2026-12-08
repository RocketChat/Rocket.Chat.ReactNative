import { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';

import AudioManager from '~/lib/methods/AudioManager';
import { type IRoomViewProps } from '../definitions';

export function useRoomAudioLifecycle(rid: string | undefined, tmid: string | undefined): void {
	const navigation = useNavigation<IRoomViewProps['navigation']>();

	useEffect(() => {
		const unsubscribeBlur = navigation.addListener('blur', () => AudioManager.pauseAudio());
		return unsubscribeBlur;
	}, [navigation]);

	useEffect(
		() => () => {
			AudioManager.unloadRoomAudios(rid, tmid);
		},
		[rid, tmid]
	);
}
