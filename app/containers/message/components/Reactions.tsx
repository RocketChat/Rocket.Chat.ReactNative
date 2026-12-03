import { StyleSheet, useWindowDimensions } from 'react-native';
import { styled, useTheme } from '@tamagui/core';

import I18n from '~/i18n';
import MessageActionTouchable from './Touchable/MessageActionTouchable';
import { CustomIcon } from '~/containers/CustomIcon';
import { AppText, Row } from '~/theme/tamagui/primitives';
import Emoji from './Emoji';
import { BUTTON_HIT_SLOP } from '../utils';
import { useMessageId, useMessageItem, useReactions } from '../stores/MessageStore';
import { useMessageUser, useReactionInit, useOnReactionPress, useOnReactionLongPress } from '../stores/MessageRoomStore';

const emojiStyles = StyleSheet.create({
	standard: {
		fontSize: 13,
		color: '#ffffff'
	},
	custom: {
		width: 19,
		height: 19
	}
});

const ReactionsRow = styled(Row, {
	flexWrap: 'wrap',
	gap: 'x4'
});

const ReactionButton = styled(MessageActionTouchable, {
	borderRadius: 'x4',
	backgroundColor: 'surfaceRoom',

	variants: {
		reacted: {
			true: { backgroundColor: 'surfaceNeutral' }
		}
	} as const
});

const ReactionContent = styled(Row, {
	justifyContent: 'center',
	alignItems: 'center',
	borderRadius: 'x4',
	borderWidth: 1,
	borderColor: 'strokeLight',
	minWidth: 46.3,
	gap: 'x4',
	paddingHorizontal: 'x4',

	variants: {
		reacted: {
			true: { borderColor: 'badgeBackgroundLevel2' }
		}
	} as const
});

interface IReaction {
	_id: string;
	emoji: string;
	usernames: string[];
}

interface IMessageReaction {
	reaction: IReaction;
}

const AddReaction = () => {
	const theme = useTheme();
	const reactionInit = useReactionInit();
	const id = useMessageId();
	const { fontScale } = useWindowDimensions();
	const height = 28 * fontScale;
	return (
		<ReactionButton
			onPress={() => reactionInit?.(id)}
			key='message-add-reaction'
			testID='message-add-reaction'
			accessibilityRole='button'
			accessibilityLabel={I18n.t('Add_reaction')}
			hitSlop={BUTTON_HIT_SLOP}
			android_ripple={{ color: theme.strokeLight.val }}>
			<ReactionContent style={{ height }}>
				<CustomIcon name='reaction-add' size={20} color={theme.badgeBackgroundLevel2.val} />
			</ReactionContent>
		</ReactionButton>
	);
};

const Reaction = ({ reaction }: IMessageReaction) => {
	const theme = useTheme();
	const item = useMessageItem();
	const id = useMessageId();
	const onReactionPress = useOnReactionPress();
	const onReactionLongPress = useOnReactionLongPress();
	const user = useMessageUser();
	const { fontScale } = useWindowDimensions();
	const height = 28 * fontScale;
	const reacted = reaction.usernames.findIndex((item: string) => item === user?.username) !== -1;
	return (
		<ReactionButton
			onPress={() => onReactionPress?.(reaction.emoji, id)}
			onLongPress={() => onReactionLongPress?.(item)}
			key={reaction.emoji}
			testID={`message-reaction-${reaction.emoji}`}
			accessibilityRole='button'
			accessibilityLabel={`${reaction.emoji}, ${reaction.usernames.length}`}
			accessibilityState={{ selected: reacted }}
			reacted={reacted}
			hitSlop={BUTTON_HIT_SLOP}
			android_ripple={{ color: theme.strokeLight.val }}>
			<ReactionContent reacted={reacted} style={{ height }}>
				<Emoji content={reaction.emoji} standardEmojiStyle={emojiStyles.standard} customEmojiStyle={emojiStyles.custom} />
				<AppText weight='semibold' fontSize='md' lineHeight='18px' color='badgeBackgroundLevel2'>
					{reaction.usernames.length}
				</AppText>
			</ReactionContent>
		</ReactionButton>
	);
};

const Reactions = () => {
	const reactions = useReactions();

	if (!Array.isArray(reactions) || reactions.length === 0) {
		return null;
	}
	return (
		<ReactionsRow>
			{reactions.map(reaction => (
				<Reaction key={reaction.emoji} reaction={reaction} />
			))}
			<AddReaction />
		</ReactionsRow>
	);
};

export default Reactions;
