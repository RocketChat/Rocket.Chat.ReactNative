import { type ReactNode, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';

import { type TToggleSettle } from '../utils/createToggleSettle';

interface IDeferredMount {
	settle: TToggleSettle;
	offset: number;
	height: number;
	children: ReactNode;
}

const DeferredMount = ({ settle, offset, height, children }: IDeferredMount) => {
	const [row] = useState(() => settle.mountRow(offset, height));
	const isHeld = useSyncExternalStore(row.subscribe, row.isHeld);

	if (isHeld) {
		return <View style={{ height }} />;
	}
	return children;
};

export default DeferredMount;
