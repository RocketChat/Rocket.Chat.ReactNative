import { type TColors } from '~/theme';
import { hasNativeHeaderBar } from '~/lib/methods/helpers/deviceInfo';

export const screenBackgroundColor = (colors: TColors, fallback: 'surfaceRoom' | 'surfaceHover'): string =>
	hasNativeHeaderBar ? colors.surfaceTint : colors[fallback];
