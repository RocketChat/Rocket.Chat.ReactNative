import { styled, View } from '@tamagui/core';

export const MessageContainer = styled(View, {
	paddingVertical: 'x4',
	width: '100%',
	paddingHorizontal: 'x12',
	flexDirection: 'column',
	gap: 'x8'
});

export const MessageContent = styled(View, {
	flex: 1,
	marginLeft: 'x10'
});
