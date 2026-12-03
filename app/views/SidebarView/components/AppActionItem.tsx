import * as List from '~/containers/List';
import { type ISidebarAppAction } from './useSidebarAppActions';

const AppActionItem = ({ item }: { item: ISidebarAppAction }) => (
	<List.Item
		title={item.title}
		translateTitle={false}
		left={() => <List.Icon name='apps' />}
		onPress={item.onPress}
		testID={item.testID}
	/>
);

export default AppActionItem;
