import { type ReactElement } from 'react';
import { DrawerActions, StackActions, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import {
	type NativeStackHeaderItem,
	type NativeStackHeaderItemMenuAction,
	type NativeStackNavigationOptions
} from '@react-navigation/native-stack';

import { showActionSheetRef } from '~/containers/ActionSheet/Provider';
import { type TIconsName } from '~/containers/CustomIcon';
import * as HeaderButton from '~/containers/Header/components/HeaderButton';
import Radio from '~/containers/Radio';
import { hasNativeHeaderBar } from '~/lib/methods/helpers/deviceInfo';
import I18n from '~/i18n';
import { formatUnreadCount } from '~/lib/methods/helpers/formatUnreadCount';
import { headerIcon } from './headerIcon';

export interface IHeaderMenuItem {
	label: string;
	icon?: TIconsName;
	checked?: boolean;
	destructive?: boolean;
	disabled?: boolean;
	testID?: string;
	onPress: () => void;
}

export interface IHeaderActionBadge {
	value?: number;
	color: string;
	textColor?: string;
}

export interface IHeaderAction {
	label: string;
	icon?: TIconsName;
	testID?: string;
	disabled?: boolean;
	tintColor?: string;
	badge?: IHeaderActionBadge;
	placement?: 'toolbar';
	variant?: 'prominent';
	onPress?: () => void;
	menu?: IHeaderMenuItem[];
}

const toNativeMenuAction = ({
	label,
	icon,
	checked,
	destructive,
	disabled,
	onPress
}: IHeaderMenuItem): NativeStackHeaderItemMenuAction => ({
	type: 'action',
	label,
	icon: icon && headerIcon(icon),
	state: checked === undefined ? undefined : checked ? 'on' : 'off',
	destructive,
	disabled,
	onPress
});

export const nativeHeaderItems = (actions: IHeaderAction[], headerTintColor?: string): NativeStackHeaderItem[] =>
	actions.map(
		({ label, icon, disabled, tintColor = headerTintColor, badge, variant, placement, onPress, menu }): NativeStackHeaderItem => {
			const sharedProps = {
				label,
				accessibilityLabel: label,
				icon: icon && headerIcon(icon),
				disabled,
				tintColor,
				variant,
				badge: badge && {
					value: badge.value === undefined ? '' : formatUnreadCount(badge.value),
					style: { backgroundColor: badge.color, color: badge.textColor }
				}
			};
			if (menu) {
				return { ...sharedProps, type: 'menu', menu: { items: menu.map(toNativeMenuAction) } };
			}
			return { ...sharedProps, type: 'button', placement, onPress: onPress ?? (() => {}) };
		}
	);

const showMenu = (menu: IHeaderMenuItem[]) => {
	let pickedOnPress: (() => void) | undefined;
	showActionSheetRef({
		options: menu.map(({ label, icon, checked, destructive, disabled, testID, onPress }) => ({
			title: label,
			icon,
			danger: destructive,
			enabled: !disabled,
			testID,
			onPress: () => {
				pickedOnPress = onPress;
			},
			right: checked === undefined ? undefined : () => <Radio check={checked} />
		})),
		onClose: () => pickedOnPress?.()
	});
};

const renderBadge = ({ value, color, textColor }: IHeaderActionBadge) =>
	value === undefined ? (
		<HeaderButton.BadgeWarn color={color} />
	) : (
		<HeaderButton.BadgeCount value={value} color={color} textColor={textColor} />
	);

export const HeaderActions = ({ actions, left = false }: { actions: IHeaderAction[]; left?: boolean }): ReactElement | null => {
	if (!actions.length) {
		return null;
	}
	return (
		<HeaderButton.Container left={left}>
			{actions.map(({ label, icon, testID, disabled, tintColor, badge, onPress, menu }) => (
				<HeaderButton.Item
					key={testID ?? label}
					iconName={icon}
					title={icon ? undefined : label}
					accessibilityLabel={label}
					testID={testID}
					color={tintColor}
					disabled={disabled}
					badge={badge ? () => renderBadge(badge) : undefined}
					onPress={() => {
						onPress?.();
						if (menu) {
							showMenu(menu);
						}
					}}
				/>
			))}
		</HeaderButton.Container>
	);
};

export const headerRightActions = (actions: IHeaderAction[]): NativeStackNavigationOptions =>
	hasNativeHeaderBar
		? { headerRight: undefined, unstable_headerRightItems: ({ tintColor }) => nativeHeaderItems(actions, tintColor) }
		: { headerRight: actions.length ? () => <HeaderActions actions={actions} /> : undefined };

export const headerLeftActions = (actions: IHeaderAction[]): NativeStackNavigationOptions =>
	hasNativeHeaderBar
		? { headerLeft: undefined, unstable_headerLeftItems: ({ tintColor }) => nativeHeaderItems(actions, tintColor) }
		: { headerLeft: actions.length ? () => <HeaderActions actions={actions} left /> : undefined };

export const headerLeftDrawer = (
	navigation: Pick<NavigationProp<ParamListBase>, 'dispatch'>,
	testID?: string
): NativeStackNavigationOptions => {
	const toggleDrawer = () => navigation.dispatch(DrawerActions.toggleDrawer());
	return hasNativeHeaderBar
		? headerLeftActions([{ label: I18n.t('Menu'), icon: 'hamburguer', onPress: toggleDrawer }])
		: { headerLeft: () => <HeaderButton.Drawer testID={testID} onPress={toggleDrawer} /> };
};

export const headerLeftClose = (onPress: () => void, testID?: string): NativeStackNavigationOptions =>
	headerLeftActions([{ label: I18n.t('Close'), icon: 'close', testID, onPress }]);

export const headerLeftCloseModal = (
	navigation: Pick<NavigationProp<ParamListBase>, 'dispatch'>,
	testID?: string
): NativeStackNavigationOptions => headerLeftClose(() => navigation.dispatch(StackActions.pop()), testID);
