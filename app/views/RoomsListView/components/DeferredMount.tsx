import { type ReactNode, useState } from 'react';
import { View } from 'react-native';

interface IDeferredMount {
	defersOnMount: boolean;
	isSettling: boolean;
	height: number;
	children: ReactNode;
}

const DeferredMount = ({ defersOnMount, isSettling, height, children }: IDeferredMount) => {
	const [isDeferred] = useState(defersOnMount);

	if (isDeferred && isSettling) {
		return <View style={{ height }} />;
	}
	return children;
};

export default DeferredMount;
