import I18n from '~/i18n';
import getRoomInfo from '~/lib/methods/getRoomInfo';
import { goRoom, type TGoRoomItem } from '~/lib/methods/helpers/goRoom';
import log from '~/lib/methods/helpers/log';
import { showToast } from '~/lib/methods/helpers/showToast';

export const openDiscussion = async (drid: string, isMasterDetail: boolean): Promise<void> => {
	const discussion = await getRoomInfo(drid).catch(error => {
		log(error);
		return null;
	});
	if (!discussion) {
		showToast(I18n.t('Room_not_found'));
		return;
	}
	await goRoom({ item: discussion as TGoRoomItem, isMasterDetail });
};
