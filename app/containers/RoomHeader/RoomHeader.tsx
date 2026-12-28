import { memo, type ReactElement } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Touchable } from 'react-native-gesture-handler';
import { KeyboardFocusView } from 'react-native-external-keyboard';

import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { useIsAccessibilityNavigationEnabled } from '~/lib/hooks/useIsAccessibilityNavigationEnabled';
import I18n from '~/i18n';
import { joinTypingUsers } from './subtitle';
import sharedStyles from '~/views/Styles';
import { MarkdownPreview } from '../markdown';
import RoomTypeIcon from '../RoomTypeIcon';
import { CustomIcon } from '../CustomIcon';
import { type IUserChannel } from '~/definitions/IMessage';
import { type TUserStatus } from '~/definitions/TUserStatus';
import { type IOmnichannelSource } from '~/definitions/IRoom';
import { type ISubscription } from '~/definitions/ISubscription';
import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import { replaceDiscussionMentions } from '~/lib/methods/helpers/discussionMentions';
import { formatStatusExpiry } from '~/lib/methods/helpers/formatStatusExpiry';
import { useTheme } from '~/theme';
import { useMasterDetail } from '~/lib/hooks/useMasterDetail';
import useStatusAccessibilityLabel from '~/lib/hooks/useStatusAccessibilityLabel';
import { type IUsersTyping } from '~/reducers/usersTyping';

const HIT_SLOP = {
	top: 5,
	right: 5,
	bottom: 5,
	left: 5
};
const TITLE_SIZE = 16;
const SUBTITLE_SIZE = 12;

const getSubTitleSize = (scale: number) => SUBTITLE_SIZE * scale;

const styles = StyleSheet.create({
	container: {
		flex: 1,
		justifyContent: 'center'
	},
	titleContainer: {
		alignItems: 'center',
		flexDirection: 'row'
	},
	title: {
		flexShrink: 1,
		...sharedStyles.textSemibold
	},
	subtitle: {
		flexShrink: 1,
		...sharedStyles.textRegular
	},
	typingUsers: {
		...sharedStyles.textSemibold
	},
	clockIcon: {
		marginRight: 4
	}
});

type TRoomHeaderSubTitle = {
	usersTyping: IUsersTyping;
	subtitle?: string;
	formattedStatusExpiry?: string;
	renderFunc?: () => ReactElement;
	scale: number;
};

type TRoomHeaderHeaderTitle = {
	title?: string;
	titleChannels?: IUserChannel[];
	tmid?: string;
	prid?: string;
	scale: number;
	testID?: string;
};

interface IRoomHeader {
	title?: string;
	subtitle?: string;
	statusExpiresAt?: string;
	type: string;
	width: number;
	height: number;
	roomUserId?: string | null;
	prid?: string;
	tmid?: string;
	teamMain?: boolean;
	status?: TUserStatus;
	usersTyping: IUsersTyping;
	isGroupChat?: boolean;
	parentTitle?: string;
	onPress: () => void;
	testID?: string;
	sourceType?: IOmnichannelSource;
	disabled?: boolean;
	abacAttributes?: ISubscription['abacAttributes'];
}

type IRoomHeaderProps = IRoomHeader;

const SubTitle = memo(({ usersTyping, subtitle, formattedStatusExpiry, renderFunc, scale }: TRoomHeaderSubTitle) => {
	const { colors } = useTheme();
	const fontSize = getSubTitleSize(scale);
	// typing
	if (usersTyping.length) {
		return (
			<Text style={[styles.subtitle, { fontSize, color: colors.fontSecondaryInfo }]} numberOfLines={1}>
				<Text style={styles.typingUsers}>{joinTypingUsers(usersTyping)} </Text>
				{usersTyping.length > 1 ? I18n.t('are_typing') : I18n.t('is_typing')}...
			</Text>
		);
	}

	// renderFunc
	if (renderFunc) {
		return renderFunc();
	}

	// subtitle
	if (subtitle) {
		if (formattedStatusExpiry) {
			return (
				<View style={styles.titleContainer}>
					<CustomIcon name='clock' size={fontSize} color={colors.fontSecondaryInfo} style={styles.clockIcon} />
					<MarkdownPreview msg={subtitle} style={[styles.subtitle, { fontSize, color: colors.fontSecondaryInfo }]} />
				</View>
			);
		}
		return <MarkdownPreview msg={subtitle} style={[styles.subtitle, { fontSize, color: colors.fontSecondaryInfo }]} />;
	}

	return null;
});

const HeaderTitle = memo(({ title, titleChannels, tmid, prid, scale, testID }: TRoomHeaderHeaderTitle) => {
	const { colors } = useTheme();
	const { isLargeFontScale } = useResponsiveLayout();

	const titleStyle = { fontSize: TITLE_SIZE * scale, color: colors.fontTitlesLabels };
	if (!tmid && !prid) {
		return (
			<Text style={[styles.title, titleStyle]} numberOfLines={isLargeFontScale ? 2 : 1} testID={testID}>
				{title}
			</Text>
		);
	}

	return <MarkdownPreview msg={title} channels={titleChannels} style={[styles.title, titleStyle]} testID={testID} />;
});

const useThreadTitle = (title = '', tmid?: string) => {
	const titleChannels = useDiscussionChannels({ text: tmid && title, messageId: tmid });
	return { titleChannels, titleAccessibilityLabel: replaceDiscussionMentions(title, titleChannels) };
};

const Header = ({
	title,
	subtitle,
	statusExpiresAt,
	parentTitle,
	type,
	status,
	width,
	height,
	roomUserId,
	prid,
	tmid,
	onPress,
	isGroupChat,
	teamMain,
	testID,
	usersTyping = [],
	sourceType,
	disabled,
	abacAttributes
}: IRoomHeaderProps) => {
	const statusAccessibilityLabel = useStatusAccessibilityLabel({
		isGroupChat,
		prid,
		roomUserId,
		status,
		teamMain,
		type
	});
	const { colors } = useTheme();
	const { fontScale } = useWindowDimensions();
	const portrait = height > width;
	let scale = 1;
	const isMasterDetail = useMasterDetail();
	// Only move focus to the header for accessibility navigation (screen reader or physical
	// keyboard); regular touch users shouldn't have focus yanked onto the header on room open.
	const autoFocusHeader = useIsAccessibilityNavigationEnabled();
	const formattedStatusExpiry = formatStatusExpiry(statusExpiresAt);
	const subtitleAccessibilityLabel = tmid ? parentTitle : subtitle;
	const fullSubtitleAccessibilityLabel = formattedStatusExpiry
		? `${subtitleAccessibilityLabel || ''}, ${formattedStatusExpiry}`
		: subtitleAccessibilityLabel || '';
	const { titleChannels, titleAccessibilityLabel } = useThreadTitle(title, tmid);
	const accessibilityLabel =
		type === 'd' && subtitleAccessibilityLabel === statusAccessibilityLabel
			? `${titleAccessibilityLabel}. ${fullSubtitleAccessibilityLabel}.`
			: `${statusAccessibilityLabel} ${titleAccessibilityLabel} ${fullSubtitleAccessibilityLabel}.`;

	if (!portrait && !tmid && !isMasterDetail) {
		if (usersTyping.length > 0 || subtitle) {
			scale = 0.8;
		}
	}

	let renderFunc;
	if (tmid) {
		renderFunc = () => (
			<View style={styles.titleContainer}>
				<RoomTypeIcon
					userId={roomUserId}
					type={prid ? 'discussion' : type}
					isGroupChat={isGroupChat}
					status={status}
					teamMain={teamMain}
					abacAttributes={abacAttributes}
				/>
				<Text style={[styles.subtitle, { color: colors.fontSecondaryInfo }]} numberOfLines={1}>
					{parentTitle}
				</Text>
			</View>
		);
	}

	const handleOnPress = () => onPress();

	return (
		<KeyboardFocusView
			// Grab focus natively as soon as the header mounts. This handles master-detail,
			// where the room list and room share the screen and focus would otherwise stay on
			// the room item, as well as moving screen-reader focus via enableA11yFocus.
			autoFocus={autoFocusHeader && !disabled}
			enableA11yFocus={autoFocusHeader && !disabled}
			focusable={!disabled}
			canBeFocused={!disabled}
			style={[styles.container, { opacity: disabled ? 0.5 : 1, height: 36.9 * fontScale }]}>
			<Touchable
				activeOpacity={0.2}
				animationDuration={{ in: 0, out: 150 }}
				testID='room-header'
				onPress={handleOnPress}
				disabled={disabled}
				hitSlop={HIT_SLOP}
				accessibilityLabel={accessibilityLabel}
				accessibilityRole='header'>
				<View style={styles.titleContainer}>
					{tmid ? null : (
						<RoomTypeIcon
							userId={roomUserId}
							type={prid ? 'discussion' : type}
							isGroupChat={isGroupChat}
							status={status}
							teamMain={teamMain}
							sourceType={sourceType}
							abacAttributes={abacAttributes}
						/>
					)}
					<HeaderTitle title={title} titleChannels={titleChannels} tmid={tmid} prid={prid} scale={scale} testID={testID} />
				</View>
				<SubTitle
					usersTyping={tmid ? [] : usersTyping}
					subtitle={subtitle}
					formattedStatusExpiry={formattedStatusExpiry}
					renderFunc={renderFunc}
					scale={scale}
				/>
			</Touchable>
		</KeyboardFocusView>
	);
};

export default Header;
