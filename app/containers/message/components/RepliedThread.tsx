import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { CustomIcon } from '~/containers/CustomIcon';
import styles from '../styles';
import I18n from '~/i18n';
import { MarkdownPreview } from '~/containers/markdown';
import { type IMessageRepliedThread } from '../interfaces';
import { useTheme } from '~/theme';
import { useDiscussionChannels } from '~/lib/hooks/useDiscussionChannels';
import { AvatarContainer } from './MessageAvatar';
import { useFetchThreadName } from '../stores/MessageRoomStore';
import { useIsEncrypted, useRepliedThreadData } from '../stores/MessageStore';

const RepliedThread = ({ isHeader }: IMessageRepliedThread) => {
	const { colors } = useTheme();
	const fetchThreadName = useFetchThreadName();
	const { tmid, tmsg, id } = useRepliedThreadData();
	const isEncrypted = useIsEncrypted();
	const displayMsg = isEncrypted ? I18n.t('E2E_Key_Error') : tmsg;
	const [fetchedName, setFetchedName] = useState<string | undefined>();

	useEffect(() => {
		if (displayMsg || !tmid) {
			return;
		}
		let ignore = false;
		const fetch = async () => {
			const threadName = fetchThreadName ? await fetchThreadName(tmid, id) : '';
			if (!ignore) {
				setFetchedName(threadName);
			}
		};
		fetch();
		return () => {
			ignore = true;
		};
	}, [tmid, id, displayMsg, fetchThreadName]);

	const msg = displayMsg || fetchedName;
	const channels = useDiscussionChannels({ text: msg, messageId: tmid });

	if (!tmid || !isHeader) {
		return null;
	}

	if (!msg) {
		return null;
	}

	return (
		<View style={styles.repliedThread} testID={`message-thread-replied-on-${msg}`}>
			<AvatarContainer>
				<CustomIcon name='threads' size={20} color={colors.fontInfo} />
			</AvatarContainer>
			<MarkdownPreview msg={msg} channels={channels} style={[styles.repliedThreadName, { color: colors.fontInfo }]} />
			<View style={styles.repliedThreadDisclosure}>
				<CustomIcon name='chevron-right' color={colors.fontSecondaryInfo} size={20} />
			</View>
		</View>
	);
};

export default RepliedThread;
