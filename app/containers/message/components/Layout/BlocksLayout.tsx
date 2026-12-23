import { StyleSheet, View } from 'react-native';

import User from '../User';
import Blocks from '../Blocks';
import Thread from '../Thread';
import Reactions from '../Reactions';
import MessageTime from '../Time';

const styles = StyleSheet.create({
	footer: {
		gap: 4
	}
});

const BlocksLayout = ({ showTimeLarge }: { showTimeLarge: boolean }) => {
	return (
		<>
			<User />
			<Blocks />
			<View style={styles.footer}>
				<Thread />
				<Reactions />
			</View>
			{showTimeLarge ? <MessageTime /> : null}
		</>
	);
};

export default BlocksLayout;
