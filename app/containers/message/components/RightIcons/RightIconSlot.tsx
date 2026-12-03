import { StyleSheet } from 'react-native';
import { styled, View } from '@tamagui/core';

import MessageActionTouchable from '../Touchable/MessageActionTouchable';

const RIGHT_ICON_SPACING = 5;

export const rightIconStyles = StyleSheet.create({
	icon: {
		paddingLeft: RIGHT_ICON_SPACING
	}
});

export const RightIconSlot = styled(View, {
	paddingLeft: RIGHT_ICON_SPACING
});

export const RightIconButton = styled(MessageActionTouchable, {
	paddingLeft: RIGHT_ICON_SPACING
});
