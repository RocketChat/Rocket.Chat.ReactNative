import { PlainMessageBody, getPlainMessageText } from '../Message/PlainMessageBody';
import { useBroadcast } from '~/containers/message/stores/MessageRoomStore';
import User from '../User';
import MessageTime from '../Time';
import { WidthAwareView } from '../WidthAwareView';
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
	let layout;
	if (blocks && blocks.length) {
		layout = <BlocksLayout showTimeLarge={showTimeLarge} />;
	} else if (type === 'jitsi_call_started') {
		layout = <JitsiLayout showTimeLarge={showTimeLarge} />;
	} else if (type === 'discussion-created') {
		layout = <DiscussionLayout showTimeLarge={showTimeLarge} />;
	} else if (isPreview) {
		layout = <PreviewLayout showTimeLarge={showTimeLarge} />;
	} else {
		layout = <StandardLayout isHeader={isHeader} showTimeLarge={showTimeLarge} />;
	}

	return <WidthAwareView>{layout}</WidthAwareView>;
};
