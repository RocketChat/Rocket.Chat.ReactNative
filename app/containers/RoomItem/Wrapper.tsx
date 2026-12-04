import { type ReactElement } from 'react';
import { styled, View } from '@tamagui/core';

import { DisplayMode } from '~/lib/constants/constantDisplayMode';
import IconOrAvatar from './IconOrAvatar';
import { type IWrapperProps } from './interfaces';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import I18n from '~/i18n';
import { Row } from '~/theme/tamagui/primitives';

const Container = styled(Row, {
	alignItems: 'center',
	gap: 'x8',
	paddingHorizontal: 'x16',

	variants: {
		topAligned: {
			true: {
				alignItems: 'flex-start',
				paddingTop: 'x8'
			}
		}
	} as const
});

const Wrapper = ({
	accessibilityLabel,
	onShowActions,
	children,
	displayMode,
	testID,
	avatar,
	type,
	rid,
	showAvatar,
	showLastMessage
}: IWrapperProps): ReactElement => {
	const { rowHeight, rowHeightCondensed } = useResponsiveLayout();
	const isExpandedWithLastMessage = displayMode === DisplayMode.Expanded && showLastMessage;
	return (
		<Container
			topAligned={isExpandedWithLastMessage}
			height={displayMode === DisplayMode.Condensed ? rowHeightCondensed : rowHeight}
			accessibilityLabel={accessibilityLabel}
			testID={testID}
			accessible
			accessibilityRole='button'
			accessibilityActions={onShowActions ? [{ name: 'showActions', label: I18n.t('Show_room_actions') }] : undefined}
			onAccessibilityAction={
				onShowActions
					? event => {
							if (event.nativeEvent.actionName === 'showActions') onShowActions();
						}
					: undefined
			}>
			<IconOrAvatar avatar={avatar} type={type} rid={rid} showAvatar={showAvatar} />
			<View flex={1}>{children}</View>
		</Container>
	);
};

export default Wrapper;
