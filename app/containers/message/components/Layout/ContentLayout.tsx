import Content from '../Content';
import Attachments from '../Attachments';
import Urls from '../Urls';
import { Location } from '../Location';
import { useAttachments } from '~/containers/message/stores/MessageStore';

export const ContentLayout = () => {
	const attachments = useAttachments();

	return (
		<>
			<Attachments attachments={attachments} variant='quote' />
			<Content />
			<Attachments attachments={attachments} />
			<Urls />
			<Location />
		</>
	);
};
