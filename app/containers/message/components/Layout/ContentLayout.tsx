import { ContentByVariant } from '../Content';
import Attachments from '../Attachments';
import Urls from '../Urls';
import { Location } from '../Location';
import { WidthAwareView } from '../WidthAwareView';
import { useLocation } from '~/containers/message/stores/MessageStore';
import { getLocationCoordinates } from '~/lib/methods/helpers/location';
import type { useContentLayout } from './useContentLayout';

export const ContentLayout = ({ attachments, variant }: Pick<ReturnType<typeof useContentLayout>, 'attachments' | 'variant'>) => {
	const location = useLocation();

	return (
		<>
			{attachments?.length ? <Attachments attachments={attachments} variant='quote' /> : null}
			<ContentByVariant variant={variant} />
			{attachments?.length ? <Attachments attachments={attachments} /> : null}
			<Urls />
			{getLocationCoordinates(location) ? (
				<WidthAwareView>
					<Location />
				</WidthAwareView>
			) : null}
		</>
	);
};
