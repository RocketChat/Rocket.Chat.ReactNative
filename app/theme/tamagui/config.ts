import { createFont, createTamagui, createTokens } from '@tamagui/core';
import { Platform } from 'react-native';

import { colors } from '~/lib/constants/colors';
import type { TSupportedThemes } from '..';

const space = {
	x0: 0,
	x1: 1,
	x2: 2,
	x4: 4,
	x6: 6,
	x8: 8,
	x10: 10,
	x12: 12,
	x16: 16,
	x20: 20,
	x24: 24,
	x32: 32
};

const tokens = createTokens({
	space,
	size: space,
	radius: {
		x0: 0,
		x2: 2,
		x4: 4,
		x8: 8,
		full: 9999
	},
	zIndex: {
		x0: 0,
		x1: 1
	},
	color: {}
});

const regularFace = { normal: 'Inter-Regular', italic: 'Inter-Regular_italic' };
const boldFace = { normal: 'Inter-Bold', italic: 'Inter-Bold_italic' };

const androidFaces = {
	100: regularFace,
	200: regularFace,
	300: regularFace,
	normal: regularFace,
	400: regularFace,
	500: { normal: 'Inter-Medium', italic: 'Inter-Medium_italic' },
	600: { normal: 'Inter-SemiBold', italic: 'Inter-SemiBold_italic' },
	700: boldFace,
	bold: boldFace
};

const inter = createFont({
	family: 'Inter',
	size: {
		xs: 12,
		sm: 13,
		md: 14,
		lg: 16
	},
	lineHeight: {
		xs: 18,
		sm: 18,
		md: 20,
		lg: 20
	},
	...(Platform.OS === 'android' && { face: androidFaces })
});

type TColorKeys = {
	[Key in keyof (typeof colors)['light']]: (typeof colors)['light'][Key] extends string ? Key : never;
}[keyof (typeof colors)['light']];

type TThemeColors = Record<TColorKeys, string>;

const toThemeColors = (theme: TSupportedThemes): TThemeColors =>
	Object.fromEntries(Object.entries(colors[theme]).filter(([, value]) => typeof value === 'string')) as TThemeColors;

export const tamaguiConfig = createTamagui({
	tokens,
	themes: {
		light: toThemeColors('light'),
		dark: toThemeColors('dark'),
		black: toThemeColors('black')
	},
	fonts: {
		body: inter
	},
	settings: {
		allowedStyleValues: 'somewhat-strict'
	}
});

export type TAppTamaguiConfig = typeof tamaguiConfig;

declare module '@tamagui/core' {
	interface TamaguiCustomConfig extends TAppTamaguiConfig {}
}
