import { palettes } from './themePalettes';

const backdropColor = '#000000';
const overlayBackground = 'rgba(31, 35, 41, 0.65)';

const light = {
	surfaceLight: '#FFFFFF',
	surfaceTint: '#F7F8FA',
	surfaceRoom: '#FFFFFF',
	surfaceNeutral: '#E4E7EA',
	surfaceDisabled: '#F7F8FA',
	surfaceHover: '#F2F3F5',
	surfaceSelected: '#D7DBE0',
	surfaceDark: '#1F2329',
	surfaceFeatured: '#5F1477',
	surfaceFeaturedHover: '#4A105D',
	surfaceHeader: '#E4E7EA',

	strokeExtraLight: '#EBECEF',
	strokeLight: '#CBCED1',
	strokeMedium: '#9EA2A8',
	strokeDark: '#6C727A',
	strokeExtraDark: '#2F343D',
	strokeExtraLightHighlight: '#D1EBFE',
	strokeHighlight: '#156FF5',
	strokeExtraLightError: '#FFC1C9',
	strokeError: '#EC0D2A',

	fontWhite: '#FFFFFF',
	fontDisabled: '#CBCED1',
	fontAnnotation: '#9EA2A8',
	fontHint: '#6C727A',
	fontSecondaryInfo: '#6C727A',
	fontDefault: '#2F343D',
	fontTitlesLabels: '#1F2329',
	fontInfo: '#095AD2',
	fontDanger: '#D40C26',
	fontPureBlack: '#2F343D',
	fontPureWhite: '#FFFFFF',

	statusBackgroundInfo: '#D1EBFE',
	statusBackgroundSuccess: '#C0F6E4',
	statusBackgroundDanger: '#FFC1C9',
	statusBackgroundWarning: '#FFECAD',
	statusBackgroundWarning2: '#FFF8E0',
	statusBackgroundService: '#FAD1B0',
	statusBackgroundService2: '#EDD0F7',
	statusFontInfo: '#095AD2',
	statusFontSuccess: '#148660',
	statusFontDanger: '#9B1325',
	statusFontWarning: '#895F00',
	statusFontWarning2: '#2F343D',
	statusFontService: '#974809',
	statusFontService2: '#7F1B9F',

	badgeBackgroundLevel1: '#6C727A',
	badgeBackgroundLevel2: '#156FF5',
	badgeBackgroundLevel3: '#F38C39',
	badgeBackgroundLevel4: '#EC0D2A',

	userPresenceOnline: '#148660',
	userPresenceBusy: '#D40C26',
	userPresenceAway: '#AC892F',
	userPresenceOffline: '#6C727A',
	userPresenceDisabled: '#F38C39',

	buttonBackgroundPrimaryDefault: '#156FF5',
	buttonBackgroundPrimaryPress: '#10529E',
	buttonBackgroundPrimaryDisabled: '#D1EBFE',

	buttonBackgroundSecondaryDefault: '#E4E7EA',
	buttonBackgroundSecondaryPress: '#9EA2A8',
	buttonBackgroundSecondaryDisabled: '#EEEFF1',

	buttonBackgroundSecondaryDangerDefault: '#E4E7EA',
	buttonBackgroundSecondaryDangerPress: '#9EA2A8',
	buttonBackgroundSecondaryDangerDisabled: '#EEEFF1',

	buttonBackgroundDangerDefault: '#EC0D2A',
	buttonBackgroundDangerPress: '#BB0B21',
	buttonBackgroundDangerDisabled: '#FFC1C9',

	buttonBackgroundSuccessDefault: '#148660',
	buttonBackgroundSuccessPress: '#0D5940',
	buttonBackgroundSuccessDisabled: '#C0F6E4',

	buttonFontPrimary: '#FFFFFF',
	buttonPrimaryDisabled: '#FFFFFF',
	buttonFontSecondary: '#1F2329',
	buttonSecondaryDisabled: '#CBCED1',
	buttonFontSecondaryDanger: '#BB0B21',
	buttonSecondaryDangerDisabled: '#F98F9D',
	buttonFontDanger: '#FFFFFF',
	buttonDangerDisabled: '#FFFFFF',
	buttonFontSuccess: '#FFFFFF',
	buttonSuccessDisabled: '#FFFFFF'
};

const dark = {
	surfaceLight: '#262931',
	surfaceTint: '#1F2329',
	surfaceRoom: '#1F2329',
	surfaceNeutral: '#2D3039',
	surfaceDisabled: '#24272E',
	surfaceHover: '#1A1E23',
	surfaceSelected: '#4C5362',
	surfaceDark: '#E4E7EA',
	surfaceFeatured: '#5F1477',
	surfaceFeaturedHover: '#4A105D',
	surfaceHeader: '#2D3039',

	strokeExtraLight: '#333842',
	strokeLight: '#404754',
	strokeMedium: '#4B5362',
	strokeDark: '#9EA2A8',
	strokeExtraDark: '#CBCED1',
	strokeExtraLightHighlight: '#D1EBFE',
	strokeHighlight: '#6292DA',
	strokeExtraLightError: '#F49AA6',
	strokeError: '#BB3E4E',

	fontWhite: '#FFFFFF',
	fontDisabled: '#60646C',
	fontAnnotation: '#9EA2A8',
	fontHint: '#9EA2A8',
	fontSecondaryInfo: '#9EA2A8',
	fontDefault: '#C1C7D0',
	fontTitlesLabels: '#F2F3F5',
	fontInfo: '#739EDE',
	fontDanger: '#D88892',
	fontPureBlack: '#2F343D',
	fontPureWhite: '#FFFFFF',

	statusBackgroundInfo: '#A8C3EB',
	statusBackgroundSuccess: '#C1EBDD',
	statusBackgroundDanger: '#F7CFD4',
	statusBackgroundWarning: '#FEEFBE',
	statusBackgroundWarning2: '#3C3625',
	statusBackgroundService: '#FCE3CF',
	statusBackgroundService2: '#EDD0F7',
	statusFontInfo: '#8DB6FC',
	statusFontSuccess: '#58AD90',
	statusFontDanger: '#D88892',
	statusFontWarning: '#CFB26C',
	statusFontWarning2: '#FFFFFF',
	statusFontService: '#CA9163',
	statusFontService2: '#C393D2',

	badgeBackgroundLevel1: '#6C727A',
	badgeBackgroundLevel2: '#2C65BA',
	badgeBackgroundLevel3: '#955828',
	badgeBackgroundLevel4: '#B43C4C',

	userPresenceOnline: '#1CBF89',
	userPresenceBusy: '#C75765',
	userPresenceAway: '#B08C30',
	userPresenceOffline: '#8B9098',
	userPresenceDisabled: '#CC7F42',

	buttonBackgroundPrimaryDefault: '#095AD2',
	buttonBackgroundPrimaryPress: '#01336B',
	buttonBackgroundPrimaryDisabled: '#012247',

	buttonBackgroundSecondaryDefault: '#404754',
	buttonBackgroundSecondaryPress: '#575F70',
	buttonBackgroundSecondaryDisabled: '#404854',

	buttonBackgroundSecondaryDangerDefault: '#404754',
	buttonBackgroundSecondaryDangerPress: '#575F70',
	buttonBackgroundSecondaryDangerDisabled: '#404854',

	buttonBackgroundDangerDefault: '#BB3E4E',
	buttonBackgroundDangerPress: '#822C37',
	buttonBackgroundDangerDisabled: '#3D2126',

	buttonBackgroundSuccessDefault: '#1D7256',
	buttonBackgroundSuccessPress: '#134937',
	buttonBackgroundSuccessDisabled: '#1E4B40',

	buttonFontPrimary: '#FFFFFF',
	buttonPrimaryDisabled: '#6C727A',
	buttonFontSecondary: '#E4E7EA',
	buttonSecondaryDisabled: '#6C727A',
	buttonFontSecondaryDanger: '#FFC1C9',
	buttonSecondaryDangerDisabled: '#6B0513',
	buttonFontDanger: '#FFFFFF',
	buttonDangerDisabled: '#757575',
	buttonFontSuccess: '#FFFFFF',
	buttonSuccessDisabled: '#757575'
};

const black = {
	...dark,
	surfaceLight: '#1C1C1C',
	surfaceTint: '#000000',
	surfaceRoom: '#000000',
	surfaceNeutral: '#2A2A2A',
	surfaceDisabled: '#121212',
	surfaceHover: '#000000',
	surfaceSelected: '#333333',
	surfaceHeader: '#000000'
};

const defaults = {
	light: {
		...light,
		backdropColor,
		overlayBackground,
		backdropOpacity: 0.3,
		attachmentLoadingOpacity: 0.7
	},
	dark: {
		...dark,
		backdropColor,
		overlayBackground,
		backdropOpacity: 0.9,
		attachmentLoadingOpacity: 0.3
	},
	black: {
		...black,
		backdropColor,
		overlayBackground,
		backdropOpacity: 0.9,
		attachmentLoadingOpacity: 0.3
	}
};

const withPalette = (base: typeof defaults.light, palette: (typeof palettes)[keyof typeof palettes]): typeof defaults.light => ({
	...base,
	surfaceLight: palette.surface,
	surfaceTint: 'tint' in palette ? palette.tint : palette.canvas,
	surfaceRoom: palette.canvas,
	surfaceNeutral: palette.secondary,
	surfaceDisabled: palette.secondary,
	surfaceHover: palette.toolbarControlHover,
	surfaceSelected: palette.updateSurface,
	surfaceDark: palette.text,
	surfaceHeader: palette.toolbar,
	strokeExtraLight: palette.border,
	strokeLight: palette.input,
	strokeMedium: palette.textMuted,
	strokeDark: palette.textMuted,
	strokeExtraDark: palette.text,
	strokeExtraLightHighlight: palette.updateSurface,
	strokeHighlight: palette.updateForeground,
	fontAnnotation: palette.textMuted,
	fontHint: palette.textMuted,
	fontSecondaryInfo: palette.textMuted,
	fontDefault: palette.text,
	fontTitlesLabels: palette.text,
	fontInfo: palette.updateForeground,
	statusBackgroundInfo: palette.updateSurface,
	statusFontInfo: palette.updateForeground,
	buttonBackgroundPrimaryDefault: palette.accent,
	buttonBackgroundPrimaryPress: palette.messageActionHover,
	buttonBackgroundPrimaryDisabled: palette.updateSurface,
	buttonFontPrimary: palette.accentForeground,
	buttonPrimaryDisabled: palette.textMuted,
	buttonBackgroundSecondaryDefault: palette.secondary,
	buttonBackgroundSecondaryPress: palette.input,
	buttonBackgroundSecondaryDisabled: palette.secondary,
	buttonBackgroundSecondaryDangerDefault: palette.secondary,
	buttonBackgroundSecondaryDangerPress: palette.input,
	buttonBackgroundSecondaryDangerDisabled: palette.secondary,
	buttonFontSecondary: palette.secondaryForeground
});

export const colors = {
	...defaults,
	'cobalt-light': withPalette(defaults.light, palettes['cobalt-light']),
	'cobalt-dark': withPalette(defaults.dark, palettes['cobalt-dark']),
	'bloom-light': withPalette(defaults.light, palettes['bloom-light']),
	'bloom-dark': withPalette(defaults.dark, palettes['bloom-dark']),
	'grove-light': withPalette(defaults.light, palettes['grove-light']),
	'grove-dark': withPalette(defaults.dark, palettes['grove-dark']),
	'ocean-light': withPalette(defaults.light, palettes['ocean-light']),
	'ocean-dark': withPalette(defaults.dark, palettes['ocean-dark']),
	'ember-light': withPalette(defaults.light, palettes['ember-light']),
	'ember-dark': withPalette(defaults.dark, palettes['ember-dark']),
	'iris-light': withPalette(defaults.light, palettes['iris-light']),
	'iris-dark': withPalette(defaults.dark, palettes['iris-dark'])
} as const;

export const themes = colors;

const themeFamilies = [
	{ id: 'cobalt', name: 'Cobalt' },
	{ id: 'bloom', name: 'Bloom' },
	{ id: 'grove', name: 'Grove' },
	{ id: 'ocean', name: 'Ocean' },
	{ id: 'ember', name: 'Ember' },
	{ id: 'iris', name: 'Iris' }
] as const;

export const themePairs = [
	{ id: 'rocket-chat', name: 'Rocket.Chat', light: 'light', dark: 'dark' },
	...themeFamilies.map(({ id, name }) => ({ id, name, light: `${id}-light`, dark: `${id}-dark` }) as const)
] as const;

export const lightThemes = themePairs.map(({ light, name }) => ({ id: light, name }));

export const darkThemes = [...themePairs.map(({ dark, name }) => ({ id: dark, name })), { id: 'black', name: 'Black' }] as const;

export const isLightTheme = (theme: keyof typeof colors) => theme === 'light' || theme.endsWith('-light');
