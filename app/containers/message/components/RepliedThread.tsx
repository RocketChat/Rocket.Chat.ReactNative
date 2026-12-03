import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { styled, useTheme, View } from '@tamagui/core';

import { CustomIcon } from '~/containers/CustomIcon';
import I18n from '~/i18n';
import { MarkdownPreview } from '~/containers/markdown';
import sharedStyles from '~/views/Styles';
import { Row } from '~/theme/tamagui/primitives';
import { type IMessageRepliedThread } from '../interfaces';
import { AvatarContainer } from './MessageAvatar';
import { useFetchThreadName } from '../stores/MessageRoomStore';
import { useIsEncrypted, useRepliedThreadData } from '../stores/MessageStore';

const styles = StyleSheet.create({
	threadName: {
		fontSize: 16,
		flex: 1,
		...sharedStyles.textRegular
	}
});

const RepliedThreadRow = styled(Row, {
	alignItems: 'center',
	gap: 'x10'
});

const Disclosure = styled(View, {
	marginLeft: 'x4',
	marginRight: 'x4',
	alignItems: 'center',
	justifyContent: 'center'
});

const RepliedThread = ({ isHeader }: IMessageRepliedThread) => {
	const theme = useTheme();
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

	if (!tmid || !isHeader) {
		return null;
	}

	const msg = displayMsg || fetchedName;

	if (!msg) {
		return null;
	}

	return (
		<RepliedThreadRow testID={`message-thread-replied-on-${msg}`}>
			<AvatarContainer>
				<CustomIcon name='threads' size={20} color={theme.fontInfo.val} />
			</AvatarContainer>
			<MarkdownPreview msg={msg} style={[styles.threadName, { color: theme.fontInfo.val }]} />
			<Disclosure>
				<CustomIcon name='chevron-right' color={theme.fontSecondaryInfo.val} size={20} />
			</Disclosure>
		</RepliedThreadRow>
	);
};

export default RepliedThread;
