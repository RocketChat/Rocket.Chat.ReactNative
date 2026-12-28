import I18n from '~/i18n';
import { showToast } from '~/lib/methods/helpers/showToast';
import log from './helpers/log';
import { toggleFollowMessage } from '../services/restApi';

export const toggleFollowThread = async (threadMessageId: string, isFollowingThread: boolean): Promise<void> => {
	try {
		await toggleFollowMessage(threadMessageId, !isFollowingThread);
		showToast(isFollowingThread ? I18n.t('Unfollowed_thread') : I18n.t('Following_thread'));
	} catch (e) {
		log(e);
	}
};
