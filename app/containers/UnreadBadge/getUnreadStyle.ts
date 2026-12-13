import { type IUnreadBadge } from '.';
import { isLightTheme, themes } from '~/lib/constants/colors';
import { type TSupportedThemes } from '~/theme';

interface IGetUnreadStyle extends Omit<IUnreadBadge, 'small' | 'style'> {
	theme: TSupportedThemes;
}

export const getUnreadStyle = ({
	unread,
	userMentions,
	groupMentions,
	theme,
	tunread,
	tunreadUser,
	tunreadGroup
}: IGetUnreadStyle) => {
	if ((!unread || unread <= 0) && !tunread?.length) {
		return {};
	}

	let backgroundColor = themes[theme].badgeBackgroundLevel1;
	const color = themes[theme].fontWhite;
	if ((userMentions && userMentions > 0) || tunreadUser?.length) {
		backgroundColor = themes[theme].badgeBackgroundLevel4;
	} else if ((groupMentions && groupMentions > 0) || tunreadGroup?.length) {
		backgroundColor = themes[theme].badgeBackgroundLevel3;
	} else if (tunread && tunread?.length > 0) {
		return isLightTheme(theme)
			? { backgroundColor: themes[theme].fontInfo, color }
			: { backgroundColor: themes[theme].buttonBackgroundPrimaryPress, color: themes[theme].buttonFontPrimary };
	}

	return {
		backgroundColor,
		color
	};
};
