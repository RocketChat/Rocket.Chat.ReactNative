import { memo } from 'react';
import { View } from '@tamagui/core';

import { AppText } from '~/theme/tamagui/primitives';

interface ITag {
	name: string;
	testID?: string;
}

const Tag = memo(({ name, testID }: ITag) => (
	<View alignSelf='center' alignItems='center' borderRadius='x4' marginHorizontal='x4' backgroundColor='strokeLight'>
		<AppText fontSize='sm' paddingHorizontal='x4' weight='semibold' color='fontHint' numberOfLines={1} testID={testID}>
			{name}
		</AppText>
	</View>
));

export default Tag;
