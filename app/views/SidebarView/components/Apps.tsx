import { memo } from 'react';

import * as List from '~/containers/List';
import AppActionItem from './AppActionItem';
import { useSidebarAppActions } from './useSidebarAppActions';

const Apps = () => {
	const appActions = useSidebarAppActions();

	if (!appActions.length) {
		return null;
	}

	return (
		<>
			<List.Header title='Apps' />
			{appActions.map(item => (
				<AppActionItem key={item.id} item={item} />
			))}
			<List.Separator />
		</>
	);
};

export default memo(Apps);
