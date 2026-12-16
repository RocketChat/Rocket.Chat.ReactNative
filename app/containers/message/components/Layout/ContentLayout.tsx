import { ContentByVariant } from '../Content';
import Attachments from '../Attachments';
import Urls from '../Urls';
import type { useContentLayout } from './useContentLayout';

export const ContentLayout = ({ attachments, variant }: Pick<ReturnType<typeof useContentLayout>, 'attachments' | 'variant'>) => {
	return (
		<>
			{attachments?.length ? <Attachments attachments={attachments} variant='quote' /> : null}
			<ContentByVariant variant={variant} />
			{attachments?.length ? <Attachments attachments={attachments} /> : null}
			<Urls />
		</>
	);
};
