import { renderHook } from '@testing-library/react-native';

import { useSidebarAppActions } from '../useSidebarAppActions';
import { triggerUserDropdownAction } from '~/lib/apps/actions';
import { type IAppActionButtonItem } from '~/lib/apps/definitions';
import { useAppActionButtons } from '~/lib/apps/useAppActionButtons';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import { logEvent } from '~/lib/methods/helpers/log';
import Navigation from '~/lib/navigation/appNavigation';

jest.mock('~/lib/apps/useAppActionButtons', () => ({ useAppActionButtons: jest.fn() }));
jest.mock('~/lib/apps/actions', () => ({ triggerUserDropdownAction: jest.fn() }));
jest.mock('~/lib/methods/helpers/log', () => ({ events: { SIDEBAR_APP_ACTION: 'sidebar_app_action' }, logEvent: jest.fn() }));
jest.mock('~/lib/hooks/useMasterDetail', () => ({ useMasterDetail: jest.fn(() => false) }));
jest.mock('~/lib/navigation/appNavigation', () => ({ dispatch: jest.fn(), popTo: jest.fn() }));

const mockedHook = useAppActionButtons as jest.Mock;

const item = (actionId: string, context: string): IAppActionButtonItem =>
	({
		id: `app-1/${actionId}`,
		label: `Label ${actionId}`,
		button: { appId: 'app-1', actionId, context, labelI18n: actionId }
	}) as IAppActionButtonItem;

describe('useSidebarAppActions', () => {
	beforeEach(() => jest.clearAllMocks());

	it('returns nothing without user dropdown buttons', () => {
		mockedHook.mockReturnValue([item('room-thing', 'roomAction')]);
		const { result } = renderHook(() => useSidebarAppActions());
		expect(result.current).toEqual([]);
	});

	it('keeps only user dropdown buttons, with their label', () => {
		mockedHook.mockReturnValue([item('open-thing', 'userDropdownAction'), item('room-thing', 'roomAction')]);
		const { result } = renderHook(() => useSidebarAppActions());
		expect(result.current).toEqual([
			expect.objectContaining({ id: 'app-1/open-thing', title: 'Label open-thing', testID: 'sidebar-app-app-1/open-thing' })
		]);
	});

	it('closes the drawer and triggers the app action', () => {
		const dropdownItem = item('open-thing', 'userDropdownAction');
		mockedHook.mockReturnValue([dropdownItem]);
		const { result } = renderHook(() => useSidebarAppActions());
		result.current[0].onPress();

		expect(logEvent).toHaveBeenCalledWith('sidebar_app_action', { appId: 'app-1', actionId: 'open-thing' });
		expect(Navigation.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'CLOSE_DRAWER' }));
		expect(triggerUserDropdownAction).toHaveBeenCalledWith(dropdownItem.button);
	});

	it('closes the settings modal on master detail and triggers the app action', () => {
		(useMasterDetail as jest.Mock).mockReturnValueOnce(true);
		const dropdownItem = item('open-thing', 'userDropdownAction');
		mockedHook.mockReturnValue([dropdownItem]);
		const { result } = renderHook(() => useSidebarAppActions());
		result.current[0].onPress();

		expect(Navigation.popTo).toHaveBeenCalledWith('DrawerNavigator');
		expect(Navigation.dispatch).not.toHaveBeenCalled();
		expect(triggerUserDropdownAction).toHaveBeenCalledWith(dropdownItem.button);
	});
});
