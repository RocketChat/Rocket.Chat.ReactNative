import { dequal } from 'dequal';
import { memo } from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from '@tamagui/core';

import { formatLastMessage } from '~/lib/methods/formatLastMessage';
import { isAndroid } from '~/lib/methods/helpers/deviceInfo';
import sharedStyles from '~/views/Styles';
import { MarkdownPreview } from '../markdown';
import { type ILastMessageProps } from './interfaces';

const styles = StyleSheet.create({
	markdownText: {
		flex: 1,
		fontSize: 14,
		lineHeight: 20,
		...sharedStyles.textRegular
	},
	androidMarkdownTextAlignFix: {
		alignSelf: 'stretch'
	}
});

const arePropsEqual = (oldProps: any, newProps: any) => dequal(oldProps, newProps);

const LastMessage = memo(({ lastMessage, type, showLastMessage, username, useRealName, isUnread }: ILastMessageProps) => {
	const theme = useTheme();

	return (
		<MarkdownPreview
			msg={formatLastMessage({
				lastMessage,
				type,
				showLastMessage,
				username,
				useRealName
			})}
			style={[
				styles.markdownText,
				{ color: isUnread ? theme.fontTitlesLabels.val : theme.fontSecondaryInfo.val },
				isAndroid && styles.androidMarkdownTextAlignFix
			]}
			numberOfLines={2}
		/>
	);
}, arePropsEqual);

export default LastMessage;
