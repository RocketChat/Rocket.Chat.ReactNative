import { PlainMessageBody, getPlainMessageText } from '../Message/PlainMessageBody';
import { useBroadcast } from '~/containers/message/stores/MessageRoomStore';
import User from '../User';
import MessageTime from '../Time';
import { useResponsiveLayout } from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import BlocksLayout from './BlocksLayout';
import JitsiLayout from './JitsiLayout';
import DiscussionLayout from './DiscussionLayout';
import PreviewLayout from './PreviewLayout';
import StandardLayout from './StandardLayout';
import { useBlocks, useMessageField } from '~/containers/message/stores/MessageStore';

export const Layout = ({ isPreview, isHeader }: { isPreview?: boolean; isHeader: boolean }) => {
	const { isLargeFontScale } = useResponsiveLayout();
	const type = useMessageField(item => item.t);
	const { blocks } = useBlocks();
	const showTimeLarge = isLargeFontScale && isHeader;

	const plainText = useMessageField(getPlainMessageText);
	const broadcast = useBroadcast();
	if (plainText && !isPreview && !broadcast) {
		return (
			<>
				{isHeader ? <User /> : null}
				{showTimeLarge ? <MessageTime /> : null}
				<PlainMessageBody text={plainText} />
			</>
		);
	}
	if (blocks && blocks.length) {
		return <BlocksLayout showTimeLarge={showTimeLarge} />;
	}
	if (type === 'jitsi_call_started') {
		return <JitsiLayout showTimeLarge={showTimeLarge} />;
	}
	if (type === 'discussion-created') {
		return <DiscussionLayout showTimeLarge={showTimeLarge} />;
	}
	if (isPreview) {
		return <PreviewLayout showTimeLarge={showTimeLarge} />;
	}
	return <StandardLayout isHeader={isHeader} showTimeLarge={showTimeLarge} />;
};
