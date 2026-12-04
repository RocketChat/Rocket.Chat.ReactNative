import { styled } from '@tamagui/core';

import { AppText, Row, type TAppTextProps } from '~/theme/tamagui/primitives';
import MessageActionTouchable from './Touchable/MessageActionTouchable';

export const ActionButtonRow = styled(Row, {
	alignItems: 'center'
});

export const ActionButton = styled(MessageActionTouchable, {
	paddingHorizontal: 'x12',
	paddingVertical: 'x8',
	flexDirection: 'row',
	alignItems: 'center',
	justifyContent: 'center',
	borderRadius: 'x4',
	backgroundColor: 'badgeBackgroundLevel2'
});

export const ActionButtonContent = styled(Row, {
	alignItems: 'center',
	gap: 'x8'
});

export const ActionButtonText = (props: TAppTextProps) => (
	<AppText weight='semibold' fontSize='xs' lineHeight='16px' color='fontWhite' {...props} />
);
