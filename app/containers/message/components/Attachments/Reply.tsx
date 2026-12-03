import { type ReactNode, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { styled, View } from '@tamagui/core';

import { type IAttachment } from '~/definitions/IAttachment';
import { fileDownloadAndPreview } from '~/lib/methods/helpers/fileDownload';
import { formatAttachmentUrl } from '~/lib/methods/helpers/formatAttachmentUrl';
import openLink from '~/lib/methods/helpers/openLink';
import { colors } from '~/lib/constants/colors';
import { useTheme } from '~/theme';
import { AppText, Row } from '~/theme/tamagui/primitives';
import RCActivityIndicator from '~/containers/ActivityIndicator';
import Markdown, { MarkdownPreview } from '~/containers/markdown';
import { useBaseUrl, useMessageUser, useTimeFormat } from '~/containers/message/stores/MessageRoomStore';
import { useIsEncrypted, useMessageId, useTranslateLanguage } from '~/containers/message/stores/MessageStore';
import MessageActionTouchable from '../Touchable/MessageActionTouchable';
import { TimeText } from '../Time';
import { getMessageFromAttachment } from '~/containers/message/utils';
import dayjs from '~/lib/dayjs';

const styles = StyleSheet.create({
	image: {
		height: 80,
		width: 80,
		borderTopLeftRadius: 4,
		borderTopRightRadius: 4,
		marginBottom: 1,
		marginLeft: 20
	}
});

const ReplyColumn = styled(View, {
	gap: 'x4'
});

const ReplyButton = styled(MessageActionTouchable, {
	flex: 1,
	flexDirection: 'row',
	alignItems: 'center',
	alignSelf: 'flex-start',
	borderLeftWidth: 2,
	borderColor: 'strokeLight'
});

const AttachmentContainer = styled(Row, {
	flex: 1,
	borderRadius: 'x4',
	paddingVertical: 'x4',
	paddingLeft: 'x8'
});

const Backdrop = styled(View, {
	position: 'absolute',
	top: 0,
	left: 0,
	right: 0,
	bottom: 0
});

const AuthorRow = styled(Row, {
	flex: 1,
	alignItems: 'center',
	gap: 'x4'
});

const TitleAndDescription = styled(View, {
	flexDirection: 'column',
	flex: 1,
	width: 200,
	gap: 'x4'
});

const FieldsRow = styled(Row, {
	flex: 1,
	flexWrap: 'wrap',
	rowGap: 'x12'
});

const FieldColumn = styled(View, {
	flexDirection: 'column',

	variants: {
		short: {
			true: { width: '50%' },
			false: { width: '100%' }
		}
	} as const
});

interface IMessageReply {
	attachment: IAttachment;
	children?: ReactNode;
}

const Title = ({ attachment }: { attachment: IAttachment }) => {
	const timeFormat = useTimeFormat();
	const time = attachment.message_link && attachment.ts ? dayjs(attachment.ts).format(timeFormat) : null;
	return (
		<AuthorRow>
			{attachment.author_name ? (
				<AppText numberOfLines={1} weight='medium' fontSize='lg' flexShrink={1} color='fontHint'>
					{attachment.author_name}
				</AppText>
			) : null}
			{time ? <TimeText>{time}</TimeText> : null}
			{attachment.title ? (
				<AppText weight='medium' fontSize='lg' flex={1}>
					{attachment.title}
				</AppText>
			) : null}
		</AuthorRow>
	);
};

const Description = ({ attachment }: { attachment: IAttachment }) => {
	const user = useMessageUser();
	const text = attachment.text || attachment.title;

	if (!text) {
		return null;
	}

	// For file attachments without explicit text, the title is just a filename (e.g., "test.py").
	// We use MarkdownPreview to avoid markdown parsing treating filenames as URLs or markdown syntax.
	// For other attachments (message quotes, embeds), the text may contain actual markdown formatting,
	// so we use the full Markdown component to preserve styling.
	const isFileName = attachment.type === 'file' && !attachment.text;

	if (isFileName) {
		return <MarkdownPreview msg={text} numberOfLines={0} />;
	}

	return <Markdown msg={text} username={user?.username} />;
};

const UrlImage = ({ image }: { image?: string }) => {
	const baseUrl = useBaseUrl();
	const user = useMessageUser();

	if (!image) {
		return null;
	}

	const uri = formatAttachmentUrl(image, user?.id ?? '', user?.token ?? '', baseUrl ?? '');
	return <Image source={{ uri }} style={styles.image} contentFit='cover' />;
};

const Fields = ({ attachment }: { attachment: IAttachment }) => {
	const user = useMessageUser();

	if (!attachment.fields) {
		return null;
	}

	return (
		<FieldsRow>
			{attachment.fields.map(field => (
				<FieldColumn key={field.title} short={!!field.short}>
					<AppText weight='semibold' fontSize='md'>
						{field.title}
					</AppText>
					<Markdown msg={field?.value || ''} username={user?.username} />
				</FieldColumn>
			))}
		</FieldsRow>
	);
};

const Reply = ({ attachment, children }: IMessageReply) => {
	const [loading, setLoading] = useState(false);
	const { theme } = useTheme();
	const baseUrl = useBaseUrl();
	const user = useMessageUser();
	const id = useMessageId();
	const isEncrypted = useIsEncrypted();
	const translateLanguage = useTranslateLanguage();

	if (!attachment || isEncrypted) {
		return null;
	}

	const msg = getMessageFromAttachment(attachment, translateLanguage);

	const onPress = async () => {
		let url = attachment.title_link || attachment.author_link;
		if (!url) {
			return;
		}
		if (attachment.type === 'file' && attachment.title_link) {
			setLoading(true);
			url = formatAttachmentUrl(attachment.title_link, user?.id ?? '', user?.token ?? '', baseUrl ?? '');
			await fileDownloadAndPreview(url, attachment, id ?? '');
			setLoading(false);
			return;
		}
		openLink(url, theme);
	};

	return (
		<ReplyColumn>
			<ReplyButton
				testID={`reply-${attachment?.author_name}-${attachment?.text}`}
				onPress={onPress}
				style={attachment.color ? { borderColor: attachment.color } : undefined}
				disabled={!!(loading || attachment.message_link)}>
				<AttachmentContainer>
					<TitleAndDescription>
						<Title attachment={attachment} />
						<Description attachment={attachment} />
						{children}
						<Fields attachment={attachment} />
						{loading ? (
							<Backdrop>
								<Backdrop backgroundColor='surfaceNeutral' opacity={colors[theme].attachmentLoadingOpacity} />
								<RCActivityIndicator />
							</Backdrop>
						) : null}
					</TitleAndDescription>
					<UrlImage image={attachment.thumb_url} />
				</AttachmentContainer>
			</ReplyButton>
			{msg ? <Markdown msg={msg} username={user?.username} /> : null}
		</ReplyColumn>
	);
};

export default Reply;
