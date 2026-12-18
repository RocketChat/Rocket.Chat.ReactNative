import { View } from 'react-native';

import styles from '~/containers/message/styles';
import MessageAvatar, { AvatarContainer } from '../MessageAvatar';
import MessageAccessibleIndex from '../MessageAccessibleIndex';
import RightIcons from '../RightIcons';
import { Layout } from '../Layout';
import { useMessageField, useMessageGrouping } from '~/containers/message/stores/MessageStore';

const FullMessage = ({ isPreview }: { isPreview?: boolean }) => {
	const isHeader = useMessageGrouping();
	const id = useMessageField(item => item.id);

	return (
		<View testID={`message-${id}`} style={styles.container}>
			<MessageAccessibleIndex>
				<View style={styles.flex}>
					{isHeader ? <MessageAvatar /> : <AvatarContainer />}
					<View style={styles.messageContent}>
						<Layout isPreview={isPreview} isHeader={isHeader} />
					</View>
					{!isHeader ? <RightIcons /> : null}
				</View>
			</MessageAccessibleIndex>
		</View>
	);
};

export default FullMessage;
