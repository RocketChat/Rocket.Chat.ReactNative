import { memo } from 'react';

import { AppText } from '~/theme/tamagui/primitives';
import { capitalize } from '~/lib/methods/helpers/room';
import { type IUpdatedAtProps } from './interfaces';

const UpdatedAt = memo(({ date, isUnread }: IUpdatedAtProps) => {
	if (!date) {
		return null;
	}
	return (
		<AppText
			marginLeft='x4'
			textSize='xs'
			weight={isUnread ? 'bold' : 'medium'}
			color={isUnread ? 'fontInfo' : 'fontDefault'}
			ellipsizeMode='tail'
			numberOfLines={1}>
			{capitalize(date)}
		</AppText>
	);
});

export default UpdatedAt;
