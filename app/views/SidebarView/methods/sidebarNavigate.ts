import { DrawerActions } from '@react-navigation/native';

import Navigation from '~/lib/navigation/appNavigation';
import { logEvent } from '~/lib/methods/helpers/log';
import { getEventName } from '~/lib/methods/helpers/log/getEventName';

export const sidebarNavigate = (route: string) => {
	logEvent(getEventName(`SIDEBAR_GO_${route.replace('StackNavigator', '').replace('View', '').toUpperCase()}`));
	Navigation.navigate(route);
	Navigation.dispatch(DrawerActions.closeDrawer());
};
