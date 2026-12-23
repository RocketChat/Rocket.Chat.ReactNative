import { StyleSheet, View } from 'react-native';

import User from '../User';
import Thread from '../Thread';
import Reactions from '../Reactions';
import Broadcast from '../Broadcast';
import MessageTime from '../Time';
import { ContentLayout } from './ContentLayout';
import { useContentLayout } from './useContentLayout';
import { useBroadcast } from '~/containers/message/stores/MessageRoomStore';

const styles = StyleSheet.create({
	body: {
		gap: 4
	},
	bodyStartsWithAttachment: {
		gap: 4,
		paddingTop: 4
	}
});

const StandardLayout = ({ showTimeLarge, isHeader }: { showTimeLarge: boolean; isHeader: boolean }) => {
	const broadcast = useBroadcast();
	const { attachments, variant, startsWithAttachment } = useContentLayout(isHeader);
	return (
		<>
			{isHeader ? <User /> : null}
			{showTimeLarge ? <MessageTime /> : null}
			<View style={startsWithAttachment ? styles.bodyStartsWithAttachment : styles.body}>
				<ContentLayout attachments={attachments} variant={variant} />
				<Thread />
				<Reactions />
				{broadcast ? <Broadcast /> : null}
			</View>
		</>
	);
};

export default StandardLayout;
