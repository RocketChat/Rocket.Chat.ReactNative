import { type ReactElement } from 'react';
import { View } from 'react-native';

import Markdown from '~/containers/markdown';
import { useMediaAutoDownload } from '~/containers/message/hooks/useMediaAutoDownload';
import { Button } from './Button';
import { MessageImage } from './Image';
import AltTextLabel from '~/containers/AltTextLabel';
import { type IImageContainer } from './definitions';
import { useMessageUser } from '~/containers/message/stores/MessageRoomStore';
import { WidthAwareView } from '~/containers/message/components/WidthAwareView';
import { useAltTextSupported } from '~/lib/hooks/useAltTextSupported';
import I18n from '~/i18n';
import { isLocalFileUri } from '~/lib/methods/helpers/formatAttachmentUrl';

const ImageContainer = ({ file, showAttachment, author, msg, imagePreview, imageType }: IImageContainer): ReactElement | null => {
	const user = useMessageUser();
	const { status, onPress, url, isEncrypted, currentFile } = useMediaAutoDownload({ file, author, showAttachment });
	const imageUri = currentFile.title_link && isLocalFileUri(currentFile.title_link) ? currentFile.title_link : url;
	const isAltTextSupported = useAltTextSupported();
	const altText = file.altText || (isAltTextSupported ? msg : undefined);
	// When no description and no caption above, fall back to a generic label so screen readers don't announce just "image button".
	const accessibilityLabel = altText?.trim() || I18n.t('A11y_image_no_description');

	const image = (
		<Button accessibilityLabel={accessibilityLabel} onPress={onPress}>
			<WidthAwareView>
				<MessageImage
					uri={imageUri}
					status={status}
					encrypted={isEncrypted}
					imagePreview={imagePreview}
					imageType={imageType}
					knownDimensions={file.image_dimensions}
				/>
			</WidthAwareView>
		</Button>
	);

	// server >= 8.4: description is alt text — show pill label below the image
	if (isAltTextSupported && altText) {
		return (
			<View style={{ gap: 4 }}>
				{image}
				<AltTextLabel altText={altText} />
			</View>
		);
	}

	// server < 8.4: description is a caption — render as Markdown above the image
	if (msg) {
		return (
			<View style={{ gap: 4 }}>
				<Markdown msg={msg} username={user?.username} />
				{image}
			</View>
		);
	}

	return image;
};

export default ImageContainer;
