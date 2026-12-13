import { StyleSheet, Text, View } from 'react-native';

import markdownStyles from '~/containers/markdown/styles';
import messageStyles from '~/containers/message/styles';
import roomStyles from '~/containers/RoomItem/styles';
import Title from '~/containers/RoomItem/Title';
import UpdatedAt from '~/containers/RoomItem/UpdatedAt';
import RoomTypeIcon from '~/containers/RoomTypeIcon';
import UnreadBadge from '~/containers/UnreadBadge';
import I18n from '~/i18n';
import { colors } from '~/lib/constants/colors';
import { ThemeContext, type TSupportedThemes, useTheme } from '~/theme';
import sharedStyles from './Styles';

const styles = StyleSheet.create({
	preview: { margin: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
	room: { paddingVertical: 10, borderBottomWidth: 1 },
	lastMessage: { flexDirection: 'row', gap: 4 },
	messages: { paddingVertical: 6 },
	avatar: { width: 36, height: 36, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
	initial: { ...sharedStyles.textSemibold, fontSize: 18 },
	header: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
	name: { ...sharedStyles.textSemibold, fontSize: 16, lineHeight: 22 }
});

const PreviewRoom = ({ reply }: { reply: string }) => {
	const { colors: palette } = useTheme();
	return (
		<View style={[roomStyles.container, styles.room, { backgroundColor: palette.surfaceTint, borderColor: palette.strokeLight }]}>
			<View style={[styles.avatar, { backgroundColor: palette.surfaceNeutral }]}>
				<Text style={[styles.initial, { color: palette.fontDefault }]}>G</Text>
			</View>
			<View style={roomStyles.centerContainer}>
				<View style={roomStyles.titleContainer}>
					<RoomTypeIcon type='c' />
					<Title name='general' isUnread />
					<UpdatedAt date='10:33' isUnread />
				</View>
				<View style={styles.lastMessage}>
					<Text style={[roomStyles.markdownText, { color: palette.fontTitlesLabels }]} numberOfLines={1}>
						Alex: {reply}
					</Text>
					<UnreadBadge unread={2} />
				</View>
			</View>
		</View>
	);
};

interface IPreviewMessage {
	name: string;
	time: string;
	text: string;
	highlighted?: boolean;
}

const PreviewMessage = ({ name, time, text, highlighted }: IPreviewMessage) => {
	const { colors: palette } = useTheme();
	return (
		<View style={messageStyles.container}>
			<View style={messageStyles.root}>
				<View
					style={[
						styles.avatar,
						messageStyles.avatar,
						{ backgroundColor: highlighted ? palette.buttonBackgroundPrimaryDefault : palette.surfaceSelected }
					]}>
					<Text style={[styles.initial, { color: highlighted ? palette.buttonFontPrimary : palette.fontDefault }]}>
						{name[0]}
					</Text>
				</View>
				<View style={messageStyles.messageContent}>
					<View style={styles.header}>
						<Text style={[styles.name, { color: palette.fontTitlesLabels }]}>{name}</Text>
						<Text style={[messageStyles.time, { color: palette.fontSecondaryInfo }]}>{time}</Text>
					</View>
					<Text style={[markdownStyles.text, { color: palette.fontDefault }]}>{text}</Text>
				</View>
			</View>
		</View>
	);
};

const ThemeConversationPreview = ({ theme }: { theme: TSupportedThemes }) => {
	const palette = colors[theme];
	const reply = I18n.t('Theme_preview_reply');
	return (
		<ThemeContext.Provider value={{ theme, colors: palette }}>
			<View testID={`theme-view-preview-${theme}`} style={[styles.preview, { borderColor: palette.strokeLight }]}>
				<PreviewRoom reply={reply} />
				<View style={[styles.messages, { backgroundColor: palette.surfaceRoom }]}>
					<PreviewMessage highlighted name='Mia' time='10:32' text={I18n.t('Theme_preview_invitation')} />
					<PreviewMessage name='Alex' time='10:33' text={reply} />
				</View>
			</View>
		</ThemeContext.Provider>
	);
};

export default ThemeConversationPreview;
