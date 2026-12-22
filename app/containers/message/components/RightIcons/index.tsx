import { type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { useMessageField } from '~/containers/message/stores/MessageStore';
import { E2E_MESSAGE_TYPE } from '~/lib/constants/keys';
import { messagesStatus } from '~/lib/constants/messagesStatus';
import Edited from './Edited';
import Encrypted from './Encrypted';
import MessageError from './MessageError';
import Pinned from './Pinned';
import ReadReceipt from './ReadReceipt';
import Translated from './Translated';

const styles = StyleSheet.create({
	actionIcons: {
		flexDirection: 'row',
		alignItems: 'center'
	}
});

const RightIcons = (): ReactElement => {
	const hasIndicators = useMessageField(
		message =>
			!!(
				message.pinned ||
				message.t === E2E_MESSAGE_TYPE ||
				message.editedBy?.username ||
				message.status === messagesStatus.ERROR ||
				message.autoTranslate
			)
	);
	return (
		<View style={styles.actionIcons}>
			{hasIndicators ? (
				<>
					<Pinned />
					<Encrypted />
					<Edited />
					<MessageError />
					<Translated />
				</>
			) : null}
			<ReadReceipt />
		</View>
	);
};

export default RightIcons;
