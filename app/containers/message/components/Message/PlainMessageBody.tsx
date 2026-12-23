import { Text, View } from 'react-native';

import type { TAnyMessageModel } from '~/definitions/IMessage';
import { useTheme } from '~/theme';
import markdownStyles from '~/containers/markdown/styles';

const hasRichContent = (message: TAnyMessageModel) =>
	Boolean(
		message.attachments?.length || message.urls?.length || message.reactions?.length || message.blocks?.length || message.location
	);

export const getPlainMessageText = (message: TAnyMessageModel): string | undefined => {
	if (
		typeof message.msg !== 'string' ||
		!message.msg ||
		message.t ||
		message.tmid ||
		message.tlm ||
		message.status ||
		message.autoTranslate ||
		hasRichContent(message)
	) {
		return undefined;
	}
	const blocks = message.md;
	const paragraph = blocks?.[0];
	if (blocks?.length !== 1 || paragraph?.type !== 'PARAGRAPH' || paragraph.value?.length !== 1) {
		return undefined;
	}
	const token = paragraph.value[0];
	return token?.type === 'PLAIN_TEXT' && token.value === message.msg ? token.value : undefined;
};

export const PlainMessageBody = ({ text }: { text: string }) => {
	const { colors } = useTheme();
	return (
		<View testID={`message-content-${text}`}>
			<Text accessibilityLabel={text} style={[markdownStyles.text, { flexShrink: 1, color: colors.fontDefault }]}>
				{text}
			</Text>
		</View>
	);
};
