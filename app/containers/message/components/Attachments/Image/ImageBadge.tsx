import { styled, View } from '@tamagui/core';

import { AppText } from '~/theme/tamagui/primitives';

const BadgeContainer = styled(View, {
	padding: 'x4',
	borderRadius: 'x4',
	backgroundColor: 'surfaceNeutral'
});

interface IImageBadge {
	title: string;
}

const ImageBadge = ({ title }: IImageBadge) => (
	<BadgeContainer>
		<AppText weight='bold' color='fontTitlesLabels'>
			{title}
		</AppText>
	</BadgeContainer>
);

export default ImageBadge;
