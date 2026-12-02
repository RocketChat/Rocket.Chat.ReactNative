import { DrawerActions } from '@react-navigation/native';

import { triggerUserDropdownAction } from '~/lib/apps/actions';
import { UIActionButtonContext } from '~/lib/apps/definitions';
import { useAppActionButtons } from '~/lib/apps/useAppActionButtons';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { events, logEvent } from '~/lib/methods/helpers/log';
import Navigation from '~/lib/navigation/appNavigation';

export interface ISidebarAppAction {
	id: string;
	title: string;
	testID: string;
	onPress: () => void;
}

export const useSidebarAppActions = (): ISidebarAppAction[] => {
	const isMasterDetail = useMasterDetail();
	return useAppActionButtons()
		.filter(({ button }) => button.context === UIActionButtonContext.USER_DROPDOWN_ACTION)
		.map(({ id, label, button }) => ({
			id,
			title: label,
			testID: `sidebar-app-${id}`,
			onPress: () => {
				logEvent(events.SIDEBAR_APP_ACTION, { appId: button.appId, actionId: button.actionId });
				if (isMasterDetail) {
					Navigation.popTo('DrawerNavigator');
				} else {
					Navigation.dispatch(DrawerActions.closeDrawer());
				}
				triggerUserDropdownAction(button);
			}
		}));
};
