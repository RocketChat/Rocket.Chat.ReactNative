import { memo } from 'react';

import { AppText } from '~/theme/tamagui/primitives';
import { type ITitleProps } from './interfaces';

const Title = memo(({ name, isUnread }: ITitleProps) => (
	<AppText
		flex={1}
		textSize='lg'
		weight={isUnread ? 'bold' : 'regular'}
		color={isUnread ? 'fontTitlesLabels' : 'fontDefault'}
		ellipsizeMode='tail'
		numberOfLines={1}>
		{name}
	</AppText>
));

export default Title;
