import { type Options } from 'react-native-image-crop-picker';

import { type TMarkdownStyle } from './interfaces';
import { hasLiquidGlass } from '~/lib/methods/helpers/deviceInfo';

export const IMAGE_PICKER_CONFIG = {
	cropping: true,
	avoidEmptySpaceAroundImage: false,
	freeStyleCropEnabled: true,
	forceJpg: true,
	includeExif: true
};

export const LIBRARY_PICKER_CONFIG: Options = {
	multiple: true,
	compressVideoPreset: 'Passthrough',
	mediaType: 'any',
	includeExif: true
};

export const VIDEO_PICKER_CONFIG: Options = {
	mediaType: 'video'
};

export const TOOLBAR_BUTTON_SIZE = 24;
const SEND_CIRCLE_PADDING = 4;
export const TOOLBAR_PADDING = 12;

export const sendCircleSize = (iconScale: number) => TOOLBAR_BUTTON_SIZE * iconScale + SEND_CIRCLE_PADDING * 2;

export const toolbarRowHeight = (iconScale: number) =>
	(hasLiquidGlass ? sendCircleSize(iconScale) : TOOLBAR_BUTTON_SIZE * iconScale) + TOOLBAR_PADDING * 2;
export const GLASS_MARGIN = 8;
export const GLASS_CORNER_RADIUS = 24;
const SYSTEM_BAR_SAFE_AREA_OVERLAP = 6;

export const restingSafeAreaDrop = (bottomInset: number) => Math.min(bottomInset, GLASS_MARGIN + SYSTEM_BAR_SAFE_AREA_OVERLAP);

export const currentSafeAreaDrop = (restingDrop: number, keyboardHeight: number, bottomInset: number) => {
	'worklet';

	return Math.max(0, restingDrop - Math.max(keyboardHeight - bottomInset, 0));
};
export const MIN_HEIGHT = 48;
export const MAX_HEIGHT = 200;

export const NO_CANNED_RESPONSES = 'no-canned-responses';

export const MARKDOWN_STYLES: Record<TMarkdownStyle, string> = {
	bold: '*',
	italic: '_',
	strike: '~',
	code: '`',
	'code-block': '```'
};
