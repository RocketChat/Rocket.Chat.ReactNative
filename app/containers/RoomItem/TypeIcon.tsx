import { memo } from 'react';
import { useTheme } from '@tamagui/core';

import RoomTypeIcon from '../RoomTypeIcon';
import { type ITypeIconProps } from './interfaces';

const TypeIcon = memo(
	({ userId, type, prid, status, isGroupChat, teamMain, size, style, sourceType, abacAttributes, isUnread }: ITypeIconProps) => {
		const theme = useTheme();
		return (
			<RoomTypeIcon
				userId={userId}
				type={prid ? 'discussion' : type}
				isGroupChat={isGroupChat}
				status={status}
				teamMain={teamMain}
				size={size}
				style={style}
				sourceType={sourceType}
				abacAttributes={abacAttributes}
				color={isUnread ? theme.fontTitlesLabels.val : theme.fontDefault.val}
			/>
		);
	}
);

export default TypeIcon;
