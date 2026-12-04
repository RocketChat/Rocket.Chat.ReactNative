import { styled, View } from '@tamagui/core';

import { type IAttachment } from '~/definitions/IAttachment';
import { type IUserMessage } from '~/definitions/IMessage';
import AudioPlayer from '~/containers/AudioPlayer';
import Markdown from '~/containers/markdown';
import { useMediaAutoDownload } from '~/containers/message/hooks/useMediaAutoDownload';
import { useMessageUser, useRid } from '~/containers/message/stores/MessageRoomStore';
import { useMessageId } from '~/containers/message/stores/MessageStore';

const AudioColumn = styled(View, {
	gap: 'x4'
});

const PlayerContainer = styled(View, {
	maxWidth: 368
});

interface IMessageAudioProps {
	file: IAttachment;
	author?: IUserMessage;
	msg?: string;
}

const MessageAudio = ({ file, author, msg }: IMessageAudioProps) => {
	const user = useMessageUser();
	const id = useMessageId();
	const rid = useRid();
	const { status, onPress, url, currentFile } = useMediaAutoDownload({ file, author });
	const fileUri = status === 'downloaded' ? (currentFile.title_link ?? url) : url;

	return (
		<AudioColumn>
			{msg ? <Markdown msg={msg} username={user?.username} /> : null}
			<PlayerContainer>
				<AudioPlayer msgId={id} fileUri={fileUri} downloadState={status} onPlayButtonPress={onPress} rid={rid ?? ''} />
			</PlayerContainer>
		</AudioColumn>
	);
};

export default MessageAudio;
