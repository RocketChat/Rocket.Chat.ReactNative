import * as List from '~/containers/List';
import NewWindowIcon from '~/containers/NewWindowIcon';
import openLink from '~/lib/methods/helpers/openLink';
import { useTheme } from '~/theme';
import { type TOpenSourceLibrary } from './useOpenSourceLibraries';

const LibraryItem = ({ library }: { library: TOpenSourceLibrary }) => {
	const { theme } = useTheme();
	return (
		<List.Item
			title={library.name}
			subtitle={`${library.version} · ${library.license}`}
			translateTitle={false}
			translateSubtitle={false}
			numberOfLines={1}
			accessibilityRole='link'
			onPress={() => openLink(library.url, theme)}
			right={() => <NewWindowIcon />}
			testID={`open-source-libraries-view-item-${library.name}`}
		/>
	);
};

export default LibraryItem;
