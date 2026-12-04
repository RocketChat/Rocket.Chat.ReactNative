import { type GetProps, styled, Text, View } from '@tamagui/core';
import { StyleSheet } from 'react-native';

export const Row = styled(View, {
	flexDirection: 'row'
});

const StyledText = styled(Text, {
	fontFamily: 'body',
	fontWeight: '400',
	textAlign: 'left',
	backgroundColor: 'transparent',
	fontVariant: ['tabular-nums'],
	color: 'fontDefault',

	variants: {
		weight: {
			regular: { fontWeight: '400' },
			medium: { fontWeight: '500' },
			semibold: { fontWeight: '600' },
			bold: { fontWeight: '700' }
		},
		textSize: {
			xs: { fontSize: 'xs', lineHeight: 'xs' },
			sm: { fontSize: 'sm', lineHeight: 'sm' },
			md: { fontSize: 'md', lineHeight: 'md' },
			lg: { fontSize: 'lg', lineHeight: 'lg' }
		}
	} as const
});

const androidTextStyle = StyleSheet.create({
	text: { includeFontPadding: false }
});

export type TAppTextProps = GetProps<typeof StyledText>;

export const AppText = ({ style, suppressHighlighting = false, ...props }: TAppTextProps) => (
	<StyledText style={[androidTextStyle.text, style]} suppressHighlighting={suppressHighlighting} {...props} />
);
