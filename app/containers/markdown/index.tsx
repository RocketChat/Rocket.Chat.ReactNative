import { useMemo, type FC } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { type Root } from '@rocket.chat/message-parser';

import { type IUserMention, type IUserChannel, type TOnLinkPress } from './interfaces';
import { buildMarkdownStyle } from './buildMarkdownStyle';
import { useMarkdownLinkPress } from './hooks/useMarkdownLinkPress';
import { useMarkdownSegments } from './hooks/useMarkdownSegments';
import { useTheme } from '~/theme';
import MarkdownText from './components/MarkdownText';
import Table from './components/Table';
import styles from './styles';

export { default as MarkdownPreview } from './components/Preview';

interface IMarkdownProps {
	msg?: string | null;
	md?: Root;
	mentions?: IUserMention[];
	username?: string;
	useRealName?: boolean;
	channels?: IUserChannel[];
	navToRoomInfo?: Function;
	onLinkPress?: TOnLinkPress;
}

const Markdown: FC<IMarkdownProps> = ({
	msg,
	md,
	mentions,
	channels,
	navToRoomInfo,
	useRealName,
	username = '',
	onLinkPress
}: IMarkdownProps) => {
	const { colors } = useTheme();
	const { fontScale } = useWindowDimensions();
	const { handleLinkPress, handleLinkLongPress } = useMarkdownLinkPress({ navToRoomInfo, onLinkPress });
	const { segments, bigEmojiOnly } = useMarkdownSegments({
		msg: String(msg || ''),
		md,
		mentions,
		channels,
		useRealName,
		username
	});
	const markdownStyle = useMemo(() => buildMarkdownStyle(colors, bigEmojiOnly, fontScale), [colors, bigEmojiOnly, fontScale]);

	if (segments.length === 0) {
		return null;
	}

	return (
		<View style={styles.blocks}>
			{segments.map((segment, index) => {
				if (segment.type === 'linebreak') {
					return <View key={`linebreak-${index}`} style={styles.lineBreak} />;
				}

				const textProps = {
					content: segment.content,
					markdownStyle,
					onLinkPress: handleLinkPress,
					onLinkLongPress: handleLinkLongPress
				};

				if (segment.type === 'table') {
					return (
						<Table key={`table-${index}`} content={segment.content}>
							<MarkdownText {...textProps} />
						</Table>
					);
				}

				return <MarkdownText key={`markdown-${index}`} {...textProps} />;
			})}
		</View>
	);
};

export default Markdown;
