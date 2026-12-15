import i18n from '~/i18n';
import navigation from '../navigation/appNavigation';
import { videoConferenceGetCapabilities, videoConferenceJoin } from '../services/restApi';
import { showErrorAlert } from './helpers/info';
import log from './helpers/log';
import openLink from './helpers/openLink';
import { openConferenceCall } from './openConferenceCall';
import { requestVoipCallPermissions } from './voipCallPermissions';

const openCall = async (providerName: string, url: string, cam?: boolean) => {
	if (providerName !== 'jitsi' && providerName !== 'core.pexip') {
		openLink(url);
		return;
	}
	// In-app calls are WebViews, so BT headset audio needs the grant. A denial must not block the call, the speaker still works.
	await requestVoipCallPermissions().catch(log);
	if (providerName === 'jitsi') {
		navigation.navigate('JitsiMeetView', { url, onlyAudio: !cam, videoConf: true });
	} else {
		navigation.navigate('VideoConfWebView', { url });
	}
};

export const videoConfJoin = async (
	callId: string,
	cam?: boolean,
	mic?: boolean,
	{ fromPush, rid }: { fromPush?: boolean; rid?: string } = {}
): Promise<void> => {
	try {
		// Read-only: checking here doesn't post a join, which the embedded page does itself once it loads.
		const capabilities = await videoConferenceGetCapabilities();

		if (capabilities.success && capabilities.providerName === 'livekit') {
			await openConferenceCall({ callId, rid });
			return;
		}

		const result = await videoConferenceJoin(callId, cam, mic);
		if (result.success) {
			const { url, providerName } = result;
			if (url) {
				await openCall(providerName, url, cam);
			} else {
				showErrorAlert(i18n.t(fromPush ? 'Missed_call' : 'error-init-video-conf'));
			}
		}
	} catch (e) {
		if (fromPush) {
			showErrorAlert(i18n.t('Missed_call'));
		} else {
			showErrorAlert(i18n.t('error-init-video-conf'));
		}
		log(e);
	}
};
