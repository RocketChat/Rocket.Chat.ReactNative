import { useContentLayout } from './useContentLayout';
import User from '../User';
import MessageTime from '../Time';
import { ContentLayout } from './ContentLayout';

const PreviewLayout = ({ showTimeLarge }: { showTimeLarge: boolean }) => {
	const { attachments, variant } = useContentLayout(false);
	return (
		<>
			<User />
			{showTimeLarge ? <MessageTime /> : null}
			<ContentLayout attachments={attachments} variant={variant} />
		</>
	);
};

export default PreviewLayout;
