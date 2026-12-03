import { transparentize } from 'color2k';
import { useState } from 'react';
import { styled, useTheme, View } from '@tamagui/core';

import { type IAttachment } from '~/definitions/IAttachment';
import { CustomIcon } from '~/containers/CustomIcon';
import Markdown from '~/containers/markdown';
import { AppText, Row } from '~/theme/tamagui/primitives';
import { useMessageUser } from '~/containers/message/stores/MessageRoomStore';
import MessageActionTouchable from '../Touchable/MessageActionTouchable';
import { BUTTON_HIT_SLOP } from '~/containers/message/utils';

const QuoteButton = styled(MessageActionTouchable, {
	flexDirection: 'row',
	alignItems: 'center',
	borderWidth: 1,
	borderRadius: 'x4',
	minHeight: 40,
	backgroundColor: 'surfaceTint',
	borderLeftColor: 'strokeLight',
	borderTopColor: 'strokeExtraLight',
	borderRightColor: 'strokeExtraLight',
	borderBottomColor: 'strokeExtraLight',
	borderLeftWidth: 2
});

const AttachmentContainer = styled(View, {
	flex: 1,
	borderRadius: 'x4',
	padding: 'x8'
});

const FieldColumn = styled(View, {
	flexDirection: 'column',
	paddingLeft: 'x10',
	paddingVertical: 'x10',

	variants: {
		short: {
			true: { width: '50%' },
			false: { width: '100%' }
		}
	} as const
});

const IconContainer = styled(View, {
	width: 'x20',
	height: 'x20',
	right: 'x8',
	top: 'x8',
	justifyContent: 'center',
	alignItems: 'center'
});

interface IMessageAttText {
	text?: string;
}

interface IMessageFields {
	attachment: IAttachment;
}

interface IMessageReply {
	attachment: IAttachment;
}

const getAccentColors = (color?: string) => {
	if (!color) {
		return null;
	}
	try {
		return {
			backgroundColor: transparentize(color, 0.8),
			borderLeftColor: color,
			borderTopColor: color,
			borderRightColor: color,
			borderBottomColor: color
		};
	} catch {
		return null;
	}
};

const AttText = ({ text }: IMessageAttText) => {
	const user = useMessageUser();

	if (!text) {
		return null;
	}

	return <Markdown msg={text} username={user?.username} />;
};

const Fields = ({ attachment }: IMessageFields) => {
	const user = useMessageUser();

	if (!attachment.fields) {
		return null;
	}

	return (
		<>
			{attachment.fields.map(field => (
				<FieldColumn key={field.title} short={!!field.short}>
					<AppText testID='collapsibleQuoteTouchableFieldTitle' weight='bold' fontSize={15}>
						{field.title}
					</AppText>
					<Markdown msg={field?.value || ''} username={user?.username} />
				</FieldColumn>
			))}
		</>
	);
};

const CollapsibleQuote = ({ attachment }: IMessageReply) => {
	const theme = useTheme();
	const [collapsed, setCollapsed] = useState(attachment?.collapsed);

	if (!attachment) {
		return null;
	}

	const onPress = () => {
		setCollapsed(!collapsed);
	};

	const accentColors = getAccentColors(attachment.color);
	const iconColor = accentColors ? attachment.color : theme.strokeMedium.val;

	return (
		<QuoteButton
			testID={`collapsibleQuoteTouchable-${attachment.title}`}
			onPress={onPress}
			marginBottom={attachment.description ? 'x4' : undefined}
			style={accentColors ?? undefined}
			hitSlop={BUTTON_HIT_SLOP}>
			<Row>
				<AttachmentContainer>
					<Row>
						<AppText weight='medium' fontSize='lg' color='fontSecondaryInfo'>
							{attachment.title}
						</AppText>
					</Row>
					{!collapsed && <AttText text={attachment.text} />}
					{!collapsed && <Fields attachment={attachment} />}
				</AttachmentContainer>
				<IconContainer>
					<CustomIcon name={!collapsed ? 'chevron-up' : 'chevron-down'} size={22} color={iconColor} />
				</IconContainer>
			</Row>
		</QuoteButton>
	);
};

export default CollapsibleQuote;
