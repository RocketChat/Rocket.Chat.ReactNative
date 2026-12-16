import { View } from 'react-native';

import { useNativeHeaderHeight } from '~/lib/hooks/useNativeHeaderHeight';

const NativeHeaderSpacer = () => {
	const height = useNativeHeaderHeight();
	return height ? <View style={{ height }} /> : null;
};

export default NativeHeaderSpacer;
