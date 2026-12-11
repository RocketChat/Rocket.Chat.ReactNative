import Content from '../Content';
import Attachments from '../Attachments';
import Urls from '../Urls';
import { Location } from '../Location';
import { WidthAwareView } from '../WidthAwareView';
import { useAttachments, useLocation } from '~/containers/message/stores/MessageStore';

export const ContentLayout = () => {
	const attachments = useAttachments();
	const location = useLocation();

	return (
		<>
			<Attachments attachments={attachments} variant='quote' />
			<Content />
			<Attachments attachments={attachments} />
			<Urls />
			{location ? (
				<WidthAwareView>
					<Location />
				</WidthAwareView>
			) : null}
		</>
	);
};
