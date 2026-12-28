import { useContext } from 'react';

import { type TActionSheetOptionsItem } from '~/containers/ActionSheet/Provider';
import { type TIconsName } from '~/containers/CustomIcon';
import { hasContext, type IAppActionButtonItem, type TRoomActionButton, UIActionButtonContext } from '~/lib/apps/definitions';
import { applyCategoryFilter } from '~/lib/apps/filters';
import { triggerAppActionButton } from '~/lib/apps/actions';
import { useAppActionButtons } from '~/lib/apps/useAppActionButtons';
import { useComposerRid, useComposerTmid } from '../ComposerStore';
import { MessageInnerContext } from '../context';

export const useComposerAppActionOptions = (): TActionSheetOptionsItem[] => {
	const rid = useComposerRid();
	const tmid = useComposerTmid();
	const { getText } = useContext(MessageInnerContext);
	const appButtons = useAppActionButtons(rid);
	if (!rid) {
		return [];
	}

	const toOption = (
		{ id, label, button }: IAppActionButtonItem<TRoomActionButton>,
		icon: TIconsName,
		testIDPrefix: string
	): TActionSheetOptionsItem => ({
		title: label,
		icon,
		danger: button.variant === 'danger',
		testID: `${testIDPrefix}-${id}`,
		onPress: () => triggerAppActionButton({ button, rid, tmid, message: getText() })
	});

	const aiOptions = appButtons
		.filter(hasContext(UIActionButtonContext.ROOM_ACTION))
		.filter(({ button }) => applyCategoryFilter(button, 'ai'))
		.map(item => toOption(item, 'stars', 'message-composer-ai-action'));
	const messageBoxOptions = appButtons
		.filter(hasContext(UIActionButtonContext.MESSAGE_BOX_ACTION))
		.filter(({ button }) => applyCategoryFilter(button, 'default'))
		.map(item => toOption(item, 'apps', 'message-composer-app-action'));

	return [...aiOptions, ...messageBoxOptions];
};
