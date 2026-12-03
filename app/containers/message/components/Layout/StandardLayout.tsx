import { styled, View } from '@tamagui/core';

import User from '../User';
import Thread from '../Thread';
import Reactions from '../Reactions';
import Broadcast from '../Broadcast';
import MessageTime from '../Time';
import { ContentLayout } from './ContentLayout';
import { useStartsWithAttachment } from './useStartsWithAttachment';

const MessageBody = styled(View, {
	gap: 'x4',

	variants: {
		startsWithAttachment: {
			true: { paddingTop: 'x4' }
		}
	} as const
});

const StandardLayout = ({ showTimeLarge }: { showTimeLarge: boolean }) => {
	const startsWithAttachment = useStartsWithAttachment();

	return (
		<>
			<User />
			{showTimeLarge ? <MessageTime /> : null}
			<MessageBody startsWithAttachment={startsWithAttachment}>
				<ContentLayout />
				<Thread />
				<Reactions />
				<Broadcast />
			</MessageBody>
		</>
	);
};

export default StandardLayout;
