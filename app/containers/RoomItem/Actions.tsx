import { memo } from 'react';
import { StyleSheet } from 'react-native';
import { styled, useTheme, View } from '@tamagui/core';
import Animated, {
	type SharedValue,
	useAnimatedStyle,
	useAnimatedReaction,
	useDerivedValue,
	useSharedValue,
	withTiming
} from 'react-native-reanimated';

import { RectButton } from '~/containers/GestureButtons';
import { CustomIcon, type TIconsName } from '../CustomIcon';
import { DisplayMode } from '~/lib/constants/constantDisplayMode';
import { getActionWidth, getFullSwipeThreshold } from './utils/swipeRelease';
import { type ILeftActionsProps, type IRightActionsProps } from './interfaces';
import I18n from '~/i18n';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { Row } from '~/theme/tamagui/primitives';

const CONDENSED_ICON_SIZE = 24;
const EXPANDED_ICON_SIZE = 28;
const EXPAND_DURATION = 300;

const styles = StyleSheet.create({
	actionButtonContainer: {
		position: 'absolute',
		justifyContent: 'center',
		top: 0
	},
	leftActionButtonContainer: {
		left: 0
	},
	rightmostActionButtonContainer: {
		right: 0
	},
	actionButton: {
		width: '100%',
		height: '100%',
		flexDirection: 'row',
		overflow: 'hidden'
	},
	actionButtonContentEnd: {
		justifyContent: 'flex-end'
	}
});

const ActionsRow = styled(Row, {
	position: 'absolute',
	left: 0,
	right: 0
});

const ActionIconSlot = styled(View, {
	height: '100%',
	alignItems: 'center',
	justifyContent: 'center'
});

const useHideExpandProgress = (transX: SharedValue<number>, width: number) => {
	const fullSwipeThreshold = getFullSwipeThreshold(width);
	const expandProgress = useSharedValue(0);

	useAnimatedReaction(
		() => -transX.value >= fullSwipeThreshold,
		(isCrossed, wasCrossed) => {
			if (isCrossed !== wasCrossed) {
				expandProgress.value = withTiming(isCrossed ? 1 : 0, { duration: EXPAND_DURATION });
			}
		}
	);

	return expandProgress;
};

export const LeftActions = memo(({ transX, isRead, width, onToggleReadPress, displayMode }: ILeftActionsProps) => {
	const theme = useTheme();

	const { rowHeight, rowHeightCondensed } = useResponsiveLayout();

	const actionWidth = getActionWidth(width);

	const animatedButtonStyles = useAnimatedStyle(() => ({
		width: Math.max(transX.value, 0)
	}));

	const isCondensed = displayMode === DisplayMode.Condensed;
	const viewHeight = { height: isCondensed ? rowHeightCondensed : rowHeight };

	return (
		<ActionsRow pointerEvents='box-none' accessibilityElementsHidden importantForAccessibility='no'>
			<Animated.View
				style={[
					styles.actionButtonContainer,
					styles.leftActionButtonContainer,
					{ backgroundColor: theme.badgeBackgroundLevel2.val },
					viewHeight,
					animatedButtonStyles
				]}>
				<RectButton
					accessible={false}
					accessibilityLabel={I18n.t(isRead ? 'Mark_unread' : 'Mark_read')}
					style={[styles.actionButton, styles.actionButtonContentEnd]}
					onPress={onToggleReadPress}>
					<ActionIconSlot width={actionWidth}>
						<CustomIcon
							size={isCondensed ? CONDENSED_ICON_SIZE : EXPANDED_ICON_SIZE}
							name={isRead ? 'flag' : 'check'}
							color={theme.fontWhite.val}
						/>
					</ActionIconSlot>
				</RectButton>
			</Animated.View>
		</ActionsRow>
	);
});

export const RightActions = memo(
	({ transX, favorite, width, toggleFav, onMoveToCategoryPress, onHidePress, displayMode }: IRightActionsProps) => {
		const theme = useTheme();

		const { rowHeight, rowHeightCondensed } = useResponsiveLayout();

		const actionWidth = getActionWidth(width);
		const expandProgress = useHideExpandProgress(transX, width);

		const buttonWidths = useDerivedValue(() => {
			const reveal = Math.max(-transX.value, 0);
			const leading = (reveal / 2) * (1 - expandProgress.value);
			return { leading, hide: reveal - leading };
		});

		const animatedLeadingStyles = useAnimatedStyle(() => ({
			width: buttonWidths.value.leading,
			right: buttonWidths.value.hide
		}));

		const animatedHideStyles = useAnimatedStyle(() => ({
			width: buttonWidths.value.hide
		}));

		const isCondensed = displayMode === DisplayMode.Condensed;
		const viewHeight = { height: isCondensed ? rowHeightCondensed : rowHeight };
		const iconSize = isCondensed ? CONDENSED_ICON_SIZE : EXPANDED_ICON_SIZE;
		const leadingAction: { backgroundColor: string; label: string; icon: TIconsName; onPress: () => void } = onMoveToCategoryPress
			? {
					backgroundColor: theme.fontPureBlack.val,
					label: 'Move_to_category',
					icon: 'folder-star',
					onPress: onMoveToCategoryPress
				}
			: {
					backgroundColor: theme.statusFontWarning.val,
					label: favorite ? 'Unfavorite' : 'Favorite',
					icon: favorite ? 'star-filled' : 'star',
					onPress: toggleFav
				};

		return (
			<ActionsRow height={viewHeight.height} pointerEvents='box-none' accessibilityElementsHidden importantForAccessibility='no'>
				<Animated.View
					style={[
						styles.actionButtonContainer,
						{ backgroundColor: leadingAction.backgroundColor },
						viewHeight,
						animatedLeadingStyles
					]}>
					<RectButton
						accessible={false}
						accessibilityLabel={I18n.t(leadingAction.label)}
						style={styles.actionButton}
						onPress={leadingAction.onPress}>
						<ActionIconSlot width={actionWidth}>
							<CustomIcon size={iconSize} name={leadingAction.icon} color={theme.fontWhite.val} />
						</ActionIconSlot>
					</RectButton>
				</Animated.View>
				<Animated.View
					style={[
						styles.actionButtonContainer,
						styles.rightmostActionButtonContainer,
						{ backgroundColor: theme.buttonBackgroundSecondaryPress.val },
						viewHeight,
						animatedHideStyles
					]}>
					<RectButton accessible={false} accessibilityLabel={I18n.t('Hide')} style={styles.actionButton} onPress={onHidePress}>
						<ActionIconSlot width={actionWidth}>
							<CustomIcon size={iconSize} name='unread-on-top-disabled' color={theme.fontWhite.val} />
						</ActionIconSlot>
					</RectButton>
				</Animated.View>
			</ActionsRow>
		);
	}
);
